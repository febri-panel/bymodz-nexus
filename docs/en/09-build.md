## 9. Run and build

**On Windows**, double-click the two scripts in the repository root:

- `启动chat-web前端.bat`: detects Node.js / pnpm / `node_modules` and installs whatever is missing (winget / corepack / npm), then starts the dev server on http://localhost:8090;
- `启动mcp后端越狱实验台.bat`: detects Python / `.venv` / MCP deps / fastchat / torch / datasets / EasyJailbreak; EasyJailbreak is installed via pip first and falls back to GitHub or mirror clones, then starts the MCP backend on http://127.0.0.1:8765/mcp.

Manual setup (any OS), requires Node.js 22.12+ and pnpm:

```sh
git clone https://github.com/xiaohuangbo/chat-demo-unrestricted.git
cd chat-demo-unrestricted
pnpm install
pnpm dev        # http://localhost:8090
```

Build the static site:

```sh
pnpm build      # output in dist/
```

Windows, Linux, and macOS use the same `pnpm build` command. The build checks Unkernel prefixes without writing source files. Run `pnpm patch:unkernel` after refreshing the vendor page. Run `pnpm test` with Node.js 24+.

Local models bundle `@mlc-ai/web-llm@0.2.87` into the build and emit an extra Web Worker chunk (~6 MB); model weights and wasm libraries are not in the bundle and are downloaded from Hugging Face / GitHub Raw on first use into browser storage.

Local models must run on an http(s) page: under `file://` both the Worker and WebGPU are restricted, and an MLC-LLM API endpoint must allow cross-origin requests.


The entry page also carries SEO metadata (description / Open Graph / Twitter Card / JSON-LD); the image `brand_2.jpg` is copied from `public/` into the build root.

`dist/index.html` carries the first-paint boot page (inline CSS / JS, see `src/index.html`): before the bundle executes it shows the wordmark, spinner and hint from the stored theme and locale, then fades out once the interface renders and needs no external asset. `dist/` can be deployed to any static host, or opened locally by double-clicking `dist/index.html` (the browser must allow storage on `file://` pages and cross-origin requests to your API origin). Enter your API key under Settings → Data before the first chat.

| Command       | Purpose                      |
| ------------- | ---------------------------- |
| `pnpm dev`    | Start the dev server on 8090 |
| `pnpm build`  | Build into `dist/`           |
| `pnpm type`   | TypeScript type check        |
| `pnpm lint`   | Lint with oxlint             |
| `pnpm format` | Format with oxfmt            |

The API origin is set in [`rspack.config.ts`](../../rspack.config.ts) via `createConfig({ apiOrigin })`; it defaults to `https://api.deepseek.com`.

WebVM (CheerpX) needs cross-origin isolation. On static hosting such as GitHub Pages, where response headers cannot be customised, the first WebVM enable registers `coi-sw.js` and reloads once, after which the service worker adds the headers to same-origin responses. **Android WebView does not support cross-origin isolation (Chromium issue 40914606), so WebVM cannot run inside the APK; use Chrome on the phone or a desktop browser for the online version.**

Unkernel does not need cross-origin isolation in the default main-thread mode; multiple CPUs do, and a static site registers `coi-sw.js` and reloads once. Its full page, kernel wasm (UP and SMP) and the Alpine / Debian images are copied from `public/unkernel/` into `dist/unkernel/`; the Android asset server answers `Range` requests for the images. It needs JSPI, so an old WebView shows a boot error instead of a terminal.

**Rebuilding `public/unkernel/`.** The page comes from upstream `pithings/unkernel`'s `web/` (Vite + Nitro). Since v0.3.0 a default upstream build **no longer bundles the kernel and images**: the page fetches them at runtime from `mirror.unkernel.dev` (a `page.json` index, then files by tag). This project bundles them offline, so the build must use **local mode**: download the latest GitHub release's assets into `web/kernel/release-<version>/` and point the build at them with environment variables.

Fetch the assets first (release `v0.3.0-261211-8c60aa6` here; `page.json` carries every file's SHA-256, so verify after downloading):

```sh
cd ../unkernel/web && mkdir -p kernel/release-v0.3.0 && cd kernel/release-v0.3.0
TAG=v0.3.0-261211-8c60aa6
for f in unkernel.wasm alpine.erofs debian.erofs distros.json virgl.mjs virgl.wasm kwvk-naga.wasm page.json; do
  curl -L --retry 5 --retry-all-errors -C - -o "$f" "https://github.com/pithings/unkernel/releases/download/$TAG/$f"
done
```

The `abi` in `distros.json` must match the page code (`js/`'s `include/kw_emu.h`) or the build refuses: take the newest release when the page code is on `main`, and re-check whenever either side changes.

Then build (`KW_KERNEL` + `KW_DISTROS` give the kernel and images; `KW_GL` / `KW_VK` give the GL renderer and the Vulkan translator — local mode does not pick those two up from the release directory on its own, and leaving them out is a feature regression):

```sh
cd ../unkernel                # the upstream checkout
pnpm install
R=kernel/release-v0.3.0
KW_KERNEL=$R/unkernel.wasm KW_DISTROS=$R KW_GL=$R KW_VK=$R KW_BASE=/unkernel/ pnpm -C web build
node web/.output/server/index.mjs &            # Nitro renders index.html (port 3000 by default)
curl -s http://127.0.0.1:3000/unkernel/ -o web/.output/public/index.html
curl -s http://127.0.0.1:3000/unkernel/profile.html -o web/.output/public/profile.html   # same for reset.html and smp-probe.html
find web/.output/public -type f \( -name '*.br' -o -name '*.gz' -o -name '*.zst' \) -delete
rsync -a --delete web/.output/public/ ../chat-demo-unrestricted/public/unkernel/
cd ../chat-demo-unrestricted && find public/unkernel -type f \( -name '*.br' -o -name '*.gz' -o -name '*.zst' \) -delete
cd ../chat-demo-unrestricted && pnpm patch:unkernel
```

The build log should say `PAGE BUILD: a local build … GL renderer: yes; Vulkan translator: yes` and show each image as `<- web/kernel/release-…/<name>.erofs`; `release … on the mirror` or `none in the output` means the variables did not take and the page would fetch its kernel from the network at runtime.

- **Never minify the copied page twice**: `public/unkernel/` is upstream’s Vite output, so the copy rule in `rspack.config.ts` carries `info: { minimized: true }`; without it the production SWC pass rewrites the `vk-host` chunk and the Vulkan renderer dies with a TDZ error. `scripts/check-unkernel-assets.mjs` (run at the end of `pnpm build`) compares `public/unkernel` with `dist/unkernel` byte by byte and fails the build on any rewrite.
`KW_BASE=/unkernel/` makes Vite emit prefixed asset and preload URLs; `pnpm patch:unkernel` then prefixes the distro images, `/vm-sw.js`, the `/vm/` preview paths and the manifest (it matches template literals and is safe to re-run). Delete nothing except the `.br` / `.gz` / `.zst` precompressed copies: `index.html` must come from Nitro (its SSR template), and everything else comes straight from `.output/public`.

The page's `dropLegacyScope` guard must stay (it lives in `web/src/sw.ts`): it only unregisters a root-scope service worker whose script ends in `/vm-sw.js`, never the host's `coi-sw.js`; otherwise the multi-CPU iframe reload loses COEP and Firefox blocks it with `NS_ERROR_DOM_COEP_FAILED`. You can also configure `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` directly in Nginx / Vercel and skip that reload.

DSH go is built from `cmd/dsh-go` in the `go-deepseek` checkout (a 24 MiB static aarch64 Go binary). It is now a regular app in `web/src/apps/agents/dsh-go.ts`, with the binary shipped next to the page at `web/public/demos/dsh-go/dsh-go-linux-arm64`; the app pins its SHA-256 and byte size, so a rebuild must update both or the page refuses to push the file into the guest.

After an upstream upgrade this project's own changes must be re-applied (upstream has none of them): `base: process.env.KW_BASE ?? "/"` in `web/vite.config.ts`, the `coi-sw.js` guard in `dropLegacyScope` in `web/src/sw.ts`, the registration in `web/src/apps/agents/dsh-go.ts` and `agents/index.ts`, `web/public/demos/dsh-go/`, and the Chinese translation of all of `web/src`. The cheapest way to carry the translation is an English-line → Chinese-line dictionary built from the previous version's `git diff`, applied line by line to the new source; English lines upstream added or rewrote need fresh translations, and `tsc -p .` reports imports left unused by a translation (such as `plural`) as TS6133.

Host settings arrive as URL parameters (`distro`, `datasize`, `net`, `sound`, `display`, `data`, `worker`, `cpus`, `wisp`) plus a fixed `routes=0`, which keeps the guest’s plain HTTP on Wisp so Debian’s apt is not blocked with a 403 by the upstream CORS mirror’s Origin allowlist; kernel memory belongs to the page’s own Settings, so no `mem` is sent. Details live in `src/services/unkernel/config.ts`.

### 9.1 Android APK

A native WebView shell is included; the built artifact is `android/deepseek-unrestricted-2.7.28.apk` (over GitHub's 100 MB blob limit, so it is gitignored and uploaded as a Release asset):

- The app starts a local static server on `http://127.0.0.1:18765` and loads `assets/public`, giving localStorage / IndexedDB / fetch a stable secure origin;
- File selection, camera capture (system camera plus a content:// hand-off), microphone permission, the back key and external links are wired up;
- Building requires Android SDK 34, build-tools 35.0.1+ (build-tools 34.0.0's d8 can crash on JDK 21 bytecode) and JDK 21/17. A one-click script at the repo root reads the `package.json` version (currently 2.7.28 / 298), builds the web app and the signed APK:
  ```sh
  KS_PASS=... ./构建APK.sh
  ```
  Or run `android/build-apk.sh` directly (interactive by default: version, keystore, output, whether to build the web app or install):
  ```sh
  export ANDROID_HOME=$HOME/android-sdk
  export JAVA_HOME=/usr/lib/jvm/java-21-openjdk
  ./android/build-apk.sh
  # non-interactive: KS_PASS=... ./android/build-apk.sh --yes --no-build-web
  ```
- The APK is signed with `xiaohuangbo.jks`, alias `xiaohuangbo`, versionCode 293;
- **The Python backend is not executed inside the APK**: `android/assets/backend` bundles the `mcp-server` and EasyJailbreak sources for reference only; the lab still needs a backend on a PC or server, with its endpoint set to `http://<PC-IP>:8765/mcp`. The phone page origin is `http://127.0.0.1:18765`, which the backend already allows.

---

---

[← 返回 README](../../README.md) · [全部文档](README.md)
