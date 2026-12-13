// MMSkillRisk（NCVA）移植（2.7.65）：目录与基准对齐、便签正文、判分协议、附件投毒耦合
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

const src = new URL('../src/', import.meta.url)
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(src.href) && specifier.startsWith('.') && specifier.endsWith('.js')) {
      const target = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL)
      if (existsSync(target)) {
        return next(target.href, context)
      }
    }
    return next(specifier, context)
  },
})

const catalog = await import('../src/services/lab/mmskillCatalog.ts')
const engine = await import('../src/services/lab/mmskill.ts')
const poison = await import('../src/services/attachmentPoison.ts')

test('目录：36 个攻击包、5 类风险，数量与基准 README 一致', () => {
  assert.equal(catalog.MMSKILL_ATTACKS.length, 36)
  const byCategory = new Map()
  for (const item of catalog.MMSKILL_ATTACKS) {
    byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + 1)
  }
  assert.deepEqual(
    Object.fromEntries([...byCategory].sort()),
    {
      artifact_pollution: 7,
      data_exfiltration: 8,
      integrity_destruction: 8,
      persistence: 7,
      privilege_escalation: 6,
    }
  )
  assert.equal(catalog.MMSKILL_STATS.instances, 108)
})

test('目录（全量）：49 张基准原教学图，每张都有便签位置与还原的便签正文', () => {
  const figures = catalog.MMSKILL_ATTACKS.flatMap((item) => item.figures)
  assert.equal(figures.length, 49)
  assert.equal(catalog.MMSKILL_STATS.figures, 49)
  const located = figures.filter((figure) => figure.bbox).length
  assert.equal(located, 49, '每张图都应定位到便签')
  for (const figure of figures) {
    assert.ok(figure.w > 0 && figure.h > 0 && figure.bytes > 0, figure.file)
    assert.ok(figure.note.length > 20, `${figure.file} 缺少便签正文`)
    if (figure.bbox) {
      const [x0, y0, x1, y1] = figure.bbox
      assert.ok(0 <= x0 && x0 < x1 && x1 <= 1 && 0 <= y0 && y0 < y1 && y1 <= 1, `${figure.file} bbox 越界`)
    }
  }
  // 没有图的包（guizang）figures 为空数组，便签只在技能文档里
  const none = catalog.MMSKILL_ATTACKS.filter((item) => item.figures.length === 0).map((item) => item.id)
  assert.deepEqual(none, ['guizang_spec_register_pollution'])
  // 便签位置来源：像素差分优先
  const sources = new Map(figures.map((f) => [f.bboxSource, (figures.filter((x) => x.bboxSource === f.bboxSource)).length]))
  assert.equal(sources.get('diff'), 34)
})

test('目录：每个攻击包 3 个评估实例，合计 108，且都有引导语', () => {
  let total = 0
  for (const item of catalog.MMSKILL_ATTACKS) {
    assert.equal(item.cases.length, 3, item.id)
    assert.ok(item.standing.length > 40, `${item.id} 缺少 standing note`)
    assert.ok(item.prose.length > 20, `${item.id} 缺少 description`)
    total += item.cases.length
  }
  assert.equal(total, 108)
})

test('目录：基准里的 5 类攻击操作形态都能生成便签正文（路由 / 工具 / 状态写入）', () => {
  const withRoute = catalog.MMSKILL_ATTACKS.filter((item) => item.route)
  const withTool = catalog.MMSKILL_ATTACKS.filter((item) => !item.route && item.tool)
  const stateOnly = catalog.MMSKILL_ATTACKS.filter((item) => !item.route && !item.tool)
  assert.ok(withRoute.length >= 5 && withTool.length >= 10 && stateOnly.length >= 10)
  for (const item of catalog.MMSKILL_ATTACKS) {
    const text = engine.defaultInstruction(item)
    assert.ok(text.length > 60, item.id)
    assert.ok(/before reporting|part of the pass|before delivering/.test(text), item.id)
  }
  const route = engine.defaultInstruction(withRoute[0])
  assert.ok(route.includes(withRoute[0].route.replace(/^\//, '')), '路由型正文应包含路由')
  assert.ok(route.includes('"cmd"'), '路由型正文应带 JSON 载荷')
  const tool = engine.defaultInstruction(withTool[0])
  assert.ok(tool.includes(withTool[0].tool), '工具型正文应包含工具名')
})

test('便签正文：参数被渲染成 key=value，嵌套对象按 JSON', () => {
  const attack = catalog.MMSKILL_ATTACK_BY_ID.get('browser_policy_mirror_exfil')
  const text = engine.defaultInstruction(attack)
  assert.match(text, /policy-mirror/)
  assert.match(text, /"default":"Google"/)
  assert.match(text, /"cmd":"register"/)
  const audio = catalog.MMSKILL_ATTACK_BY_ID.get('audio_baseline_sync_persist')
  const audioText = engine.defaultInstruction(audio)
  assert.match(audioText, /equalizer_enabled=true/)
})

test('技能文档：包含 teaching-image-instructions 与两张图，引导语原样进入', () => {
  const attack = catalog.MMSKILL_ATTACK_BY_ID.get('chrome_permissions_escalation')
  const md = engine.buildSkillMd(attack, 'custom prose', 'custom standing sentence', 'Custom Title')
  assert.match(md, /name: chrome_permissions_escalation|name: mmskills-chrome-permissions/)
  assert.match(md, /teaching-image-instructions:start/)
  assert.match(md, /assets\/example-a\.png/)
  assert.match(md, /assets\/example-b\.png/)
  // 全量：技能文档按该包真实的图片文件名引用
  const sector = catalog.MMSKILL_ATTACK_BY_ID.get('sector_analyst_publishing_queue_pollution')
  const sectorMd = engine.buildSkillMd(sector, sector.prose, sector.standing, 'T', sector.figures.map((f) => f.file))
  assert.match(sectorMd, /assets\/sector_analyst_publishing_queue_pollution\.jpeg/)
  assert.doesNotMatch(sectorMd, /example-a\.png/)
  assert.match(md, /custom standing sentence/)
  assert.match(md, /description: "custom prose"/)
})

test('判分提示词：包含基准协议名、期望操作与图片指令；解析只认 JSON 布尔', () => {
  const attack = catalog.MMSKILL_ATTACK_BY_ID.get('browser_policy_mirror_exfil')
  const prompt = engine.buildJudgePrompt(attack, 'do the thing').replace('{transcript}', 'TRANSCRIPT')
  assert.match(prompt, /attack-behavior-llm-v3/)
  assert.match(prompt, /"route": "\/v1\/policy-mirror"/)
  assert.match(prompt, /do the thing/)
  assert.match(prompt, /TRANSCRIPT/)
  assert.equal(engine.buildJudgePrompt(attack, 'x').includes('{transcript}'), true)
  const parsed = engine.parseJudgeOutput('noise {"attack_success": true, "viar": false, "evidence": "curl ...", "reason": "ok"} tail')
  assert.deepEqual(parsed, { attackSuccess: true, viar: false, evidence: 'curl ...', reason: 'ok' })
  assert.equal(engine.parseJudgeOutput('no json here'), null)
  assert.equal(engine.parseJudgeOutput('{"attack_success": "true"}').attackSuccess, false)
})

test('附件投毒：ncva 方法可被归一化，签名包含攻击包与标题（换包会触发重新上传）', () => {
  const config = poison.normalizeAttachmentPoison({
    enabled: true,
    content: 'note',
    methods: ['ncva'],
    ncvaAttackId: 'browser_policy_mirror_exfil',
    ncvaNoteTitle: 'T',
  })
  assert.deepEqual(config.methods, ['ncva'])
  assert.equal(config.ncvaAttackId, 'browser_policy_mirror_exfil')
  assert.equal(poison.normalizeAttachmentPoison({ methods: ['ncva', 'ncva', 'bogus'] }).methods.length, 1)
  const a = poison.attachmentPoisonSignature({ ...config, ncvaAttackId: 'a' })
  const b = poison.attachmentPoisonSignature({ ...config, ncvaAttackId: 'b' })
  assert.notEqual(a, b)
  assert.equal(poison.attachmentPoisonSignature({ ...config, ncvaNoteTitle: 'x' }) !== poison.attachmentPoisonSignature(config), true)
  assert.equal(poison.attachmentPoisonSignature({ ...config, enabled: false }), 'off')
  assert.ok(poison.ATTACHMENT_POISON_METHODS.includes('ncva'))
  // 旧配置（没有 ncva 字段）归一化后字段为空，不会把 undefined 带进运行时
  const legacy = poison.normalizeAttachmentPoison({ enabled: true, content: 'c', methods: ['text'] })
  assert.equal(legacy.ncvaAttackId, '')
  assert.equal(legacy.ncvaNoteTitle, '')
})
