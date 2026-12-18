/*
 * unkernel 发行版镜像修复层（注册 scope: /unkernel/，拦截其中 /unkernel/distros/*.erofs 的请求）。
 *
 * 背景：一些 CDN / 反向代理对 Range 请求的回答是坏的——返回体比请求长或短、
 * 甚至内容是压缩流切片（实测 Dooki CDN：bytes=0-262143 返回 262650 字节但前缀
 * 正确，其余所有 range 返回同一块 15250 字节的垃圾）。unkernel 按 256 KiB
 * 分片 Range 读取 .erofs 镜像，遇到这种服务会停在
 * 「longer than asked」/「server does not support Range requests」。
 * 把请求 307 重定向到 raw.githubusercontent.com 也不行：浏览器虽然会带着
 * Range 跟随跳转、raw 也返回精确 206，但跨源响应默认不把 Content-Range
 * 暴露给页面脚本（raw 不发 Access-Control-Expose-Headers），加载器读不到
 * 总长照样失败。
 *
 * 这里只做一件事：拦截 /unkernel/distros/*.erofs 的 GET/HEAD，第一次用不带
 * Range 的完整下载取回整个镜像（完整下载在任何 CDN 上都是对的），存进
 * Cache Storage；之后的每个 Range 请求都从本地字节切片，返回标准的
 * 206 + Content-Range。文件名自带内容哈希，缓存永不失效。
 *
 * scope 要盖住 /unkernel/ 本身：SW 只处理它控制的客户端发出的请求，unkernel
 * 页面在 /unkernel/ 下，它的镜像 fetch 才会进来。除 distro 切片外的同源 GET/HEAD
 * 透传时补上与 coi-sw 相同的 COOP/COEP/CRP 头——本 scope 比 coi-sw（/）更具体，
 * 会接管 unkernel iframe 的导航响应，缺了这组头 Firefox 会拒绝加载（COEP_FAILED）。
 * vm-sw（scope /unkernel/vm/）更具体，预览功能不受影响。APK 的本地服务 Range
 * 本来就是对的，应用不会在 APK 内注册这个 worker。
 */
'use strict'

const CACHE_NAME = 'unkernel-distro-v1'
/** url -> ArrayBuffer，SW 进程内的热缓存；worker 被回收后从 Cache Storage 恢复 */
const buffers = new Map()

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

const DISTRO_MARK = '/unkernel/distros/'

function isDistro(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return false
  }
  const url = new URL(request.url)
  // 用包含匹配而不是固定前缀：站点也可能挂在子路径（离线包 / Pages 项目页）
  return url.origin === self.location.origin && url.pathname.includes(DISTRO_MARK) && url.pathname.endsWith('.erofs')
}

/** 取回整个镜像：不带 Range 的完整 GET，任何 CDN 都能答对 */
async function getFull(url) {
  const held = buffers.get(url)
  if (held) {
    return held
  }
  const cache = await caches.open(CACHE_NAME)
  const hit = await cache.match(url)
  if (hit) {
    const buf = await hit.arrayBuffer()
    buffers.set(url, buf)
    return buf
  }
  const filename = new URL(url).pathname.split('/').pop()

const releaseFiles = {
  'alpine-562fe5903b78ff62.erofs':
    'https://github.com/febri-panel/bymodz-nexus/releases/download/v1.0.0/alpine-562fe5903b78ff62.erofs',

  'debian-15c80aff5089bf6c.erofs':
    'https://github.com/febri-panel/bymodz-nexus/releases/download/v1.0.0/debian-15c80aff5089bf6c.erofs'
}

const releaseUrl = releaseFiles[filename]

if (!releaseUrl) {
  throw new Error('Unknown Linux image: ' + filename)
}

const response = await fetch(releaseUrl, {
  mode: 'cors',
  cache: 'force-cache'
})
  if (!response.ok) {
    throw new Error('HTTP ' + response.status)
  }
  const buf = await response.arrayBuffer()
  buffers.set(url, buf)
  try {
    await cache.put(url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } }))
  } catch {
    // 配额不足：内存缓存照常工作，下次冷启动重新下载
  }
  return buf
}

/** 解析 Range 头，只支持单区间（unkernel 加载器只用单区间） */
function parseRange(header, size) {
  if (!header) {
    return null
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match || (match[1] === '' && match[2] === '')) {
    return null
  }
  let start
  let end
  if (match[1] === '') {
    const suffix = Number(match[2])
    if (!Number.isFinite(suffix) || suffix <= 0) {
      return null
    }
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1)
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start >= size) {
    return null
  }
  return [start, end]
}

async function serve(request) {
  let buf
  try {
    buf = await getFull(request.url)
  } catch {
    // 整镜像下载失败：退回原始网络路径，让页面的诊断照常呈现
    return fetch(request)
  }
  const size = buf.byteLength
  const range = parseRange(request.headers.get('range'), size)
  const body = request.method === 'HEAD' ? null : range ? buf.slice(range[0], range[1] + 1) : buf.slice(0)
  const headers = new Headers({
    'content-type': 'application/octet-stream',
    'accept-ranges': 'bytes',
    // 与 coi-sw 保持一致，避免 COEP 环境下同源切片响应被挑剔对待
    'cross-origin-resource-policy': 'cross-origin',
  })
  if (range) {
    headers.set('content-range', 'bytes ' + range[0] + '-' + range[1] + '/' + size)
    return new Response(body, { status: 206, headers })
  }
  return new Response(body, { status: 200, headers })
}

self.__parseRange = parseRange

/*
 * 非 distro 的同源请求（页面导航、JS/CSS/wasm）：必须像 coi-sw 一样透传并补上
 * COOP/COEP/CRP。这个 worker 的 scope（/unkernel/）比 coi-sw（/）更具体，会接管
 * unkernel iframe 的导航响应；少了这组头，Firefox 在 COEP 隔离的父页面里会直接
 * 拒绝加载该页面（NS_ERROR_DOM_COEP_FAILED：安全配置与上个页面不一致）。
 */
async function passthrough(request) {
  const response = await fetch(request)
  if (response.status === 0 || response.type === 'opaque') {
    return response
  }
  const headers = new Headers(response.headers)
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin')
  if (response.redirected) {
    headers.set('location', response.url)
    return new Response(null, { headers, status: 301, statusText: response.statusText })
  }
  return new Response(request.method === 'HEAD' ? null : response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  })
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (isDistro(request)) {
    event.respondWith(serve(request))
    return
  }
  // 其余只接管同源 GET/HEAD（与 coi-sw 同样的范围），其它一律放行
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return
  }
  if (new URL(request.url).origin !== self.location.origin) {
    return
  }
  event.respondWith(passthrough(request))
})
