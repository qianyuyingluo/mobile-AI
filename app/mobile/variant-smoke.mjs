// Run against assets/web extracted from the built mobile-AI APK.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile, mkdtemp } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { resolve, join, extname, sep } from 'node:path'
import { tmpdir } from 'node:os'

if (!process.argv[2]) throw new Error('Usage: node app/mobile/variant-smoke.mjs <extracted assets/web directory>')
const root = resolve(process.argv[2])
const require = createRequire(new URL('../apps/web/package.json', import.meta.url))
const { chromium } = require('playwright')
const screenshots = await mkdtemp(join(tmpdir(), 'mobile-ai-ui-'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
const requests = [], errors = [], artworkRequests = []
const server = createServer(async (req, res) => {
  if (req.url === '/v1/chat/completions') {
    let body = ''; for await (const chunk of req) body += chunk
    requests.push(JSON.parse(body))
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: ' + JSON.stringify({ choices: [{ delta: { content: '# 测试回复\n\n公式：$E=mc^2$' } }] }) + '\n\ndata: [DONE]\n\n')
    return
  }
  const file = resolve(root, '.' + (req.url === '/' ? '/index.html' : new URL(req.url, 'http://localhost').pathname))
  if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return }
  try { res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }); res.end(await readFile(file)) }
  catch { res.writeHead(404).end() }
})
server.listen(0, '127.0.0.1'); await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 4, isMobile: true, hasTouch: true })
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => { if (/avatar\.webp|animations\//.test(req.url())) artworkRequests.push(req.url()) })
  await page.goto(origin)
  assert.equal(await page.title(), 'mobile-AI')
  assert.equal(await page.locator('#open-sidebar img, #open-sidebar span').count(), 0)
  assert.equal(await page.locator('#open-sidebar svg').count(), 1)
  assert.equal(await page.locator('#animation').isVisible(), false)
  assert(!await page.locator('body').innerText().then(text => /绫音|樱洛|猫娘/.test(text)))
  await page.getByRole('button', { name: '设置模型', exact: true }).click()
  await page.locator('.yingluo-model-settings[data-panel-state="open"]').waitFor()
  await page.getByRole('button', { name: '添加模型提供商', exact: true }).waitFor()
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await page.locator('.yingluo-model-settings').waitFor({ state: 'hidden' })
  await page.screenshot({ path: join(screenshots, 'light.png') })
  assert.equal(await page.locator('body').getAttribute('data-palette'), 'default')
  assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.locator('#open-sidebar').click()
  await page.locator('#sidebar[data-panel-state="open"]').waitFor()
  assert.equal(await page.locator('#sidebar-title').innerText(), 'mobile-AI')
  assert.equal(await page.locator('#sidebar .brand-gear').count(), 1)
  await page.screenshot({ path: join(screenshots, 'dark-sidebar.png') })
  // Simulate the 40dp camera cutout and bottom gesture area on the Android host.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--android-top', '40px')
    document.documentElement.style.setProperty('--android-bottom', '16px')
  })
  assert((await page.locator('.sidebar-header').boundingBox()).y >= 40)
  await page.locator('#open-preferences').click()
  const preferences = page.locator('#preferences')
  assert(await preferences.isVisible())
  assert.equal((await preferences.boundingBox()).y, 0)
  assert((await page.locator('.pref-header').boundingBox()).y >= 40)
  assert.equal(await page.locator('#transcript').evaluate(el => getComputedStyle(el).scrollPaddingTop), '104px')
  assert(await page.locator('#system-theme').isChecked())
  assert(!/默认模型|聊天气泡风格|工具调用过程可见性|多端同步/.test(await preferences.innerText()))
  await page.screenshot({ path: join(screenshots, 'dark-settings.png'), scale: 'css' })
  await page.locator('#dark-mode').click()
  assert(!await page.locator('#system-theme').isChecked())
  await page.waitForTimeout(450)
  await page.screenshot({ path: join(screenshots, 'light-settings.png'), scale: 'css' })
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('--android-top')
    document.documentElement.style.removeProperty('--android-bottom')
  })
  const palette = () => page.locator('body').getAttribute('data-palette')
  const openPreferences = async () => {
    await page.locator('#open-sidebar').click()
    await page.locator('#sidebar[data-panel-state="open"]').waitFor()
    await page.locator('#sidebar-brand').click()
    await preferences.waitFor()
  }
  const backgrounds = new Set()
  const controlColors = new Map()
  for (const theme of ['sakura', 'wisteria', 'matcha', 'cream', 'default', 'sky', 'moonlight']) {
    await page.locator('#pref-preview').click()
    assert.equal(await page.locator('#pref-samples button').count(), 8)
    assert.equal(await page.locator('#pref-samples [aria-pressed=true]').getAttribute('data-palette'), await palette())
    if (theme === 'sakura') await page.screenshot({ path: join(screenshots, 'theme-picker.png'), scale: 'css' })
    const card = page.locator('#pref-samples [data-palette=' + theme + ']')
    const background = await card.locator('.sample-chat').evaluate(el => getComputedStyle(el).backgroundColor)
    await card.click()
    await page.locator('#sidebar').waitFor({ state: 'hidden' })
    assert.equal(await palette(), theme)
    assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), background)
    backgrounds.add(background)
    assert.equal(await page.locator('body').evaluate(el => el.hasAttribute('data-tinted')), theme !== 'default')
    if (theme === 'default') assert.equal(background, 'rgb(255, 255, 255)')
    await openPreferences()
    const styles = await page.evaluate(() => {
      const css = selector => getComputedStyle(document.querySelector(selector))
      return {
        send: css('#send-gradient stop').stopColor,
        globe: css('#search-gradient stop').stopColor,
        toggle: css('#modern-ui').backgroundImage,
        sidebar: css('#open-preferences').backgroundImage,
        primary: css('#memory-form .action').backgroundColor,
        back: css('#preferences .pref-header button').color,
        save: css('#pref-confirm').backgroundColor,
      }
    })
    for (const [name, color] of Object.entries(styles)) {
      if (!controlColors.has(name)) controlColors.set(name, new Set())
      controlColors.get(name).add(color)
    }
    if (theme === 'matcha') await page.screenshot({ path: join(screenshots, 'matcha.png'), scale: 'css' })
  }
  assert.equal(backgrounds.size, 7)
  for (const [name, colors] of controlColors) assert.equal(colors.size, 7, name)
  assert(await page.locator('#dark-mode').isChecked())
  await page.locator('#system-theme').check()
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForSelector('body[data-palette=sky]')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForSelector('body[data-palette=moonlight]')
  await page.locator('#pref-thought').uncheck()
  await page.locator('#pref-size').selectOption('large')
  await page.locator('#pref-model').click()
  await page.locator('.yingluo-model-settings[data-panel-state="open"]').waitFor()
  await page.getByRole('button', { name: '添加模型提供商', exact: true }).waitFor()
  await page.screenshot({ path: join(screenshots, 'night-model.png'), scale: 'css' })
  await page.evaluate(() => window.yingluoBack())
  await page.locator('.yingluo-model-settings').waitFor({ state: 'hidden' })
  assert(await preferences.isVisible())
  await page.locator('#pref-memory').click()
  await page.locator('#chat-memory[data-panel-state="open"]').waitFor()
  await page.screenshot({ path: join(screenshots, 'night-memory.png'), scale: 'css' })
  await page.evaluate(() => window.yingluoBack())
  await page.locator('#chat-memory').waitFor({ state: 'hidden' })
  await page.locator('#modern-ui').uncheck()
  await preferences.waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('#open-sidebar').click()
  await page.locator('#sidebar[data-panel-state="open"]').waitFor()
  assert(await page.locator('#sidebar #dark-mode').isVisible())
  assert.equal(await palette(), null)
  assert(!await page.locator('body').evaluate(el => el.hasAttribute('data-tinted')))
  await page.locator('#dark-mode').uncheck()
  await page.locator('#legacy-ui').check()
  await preferences.waitFor()
  assert.equal(await palette(), 'moonlight')
  assert(!await page.locator('#pref-thought').isChecked())
  assert.equal(await page.locator('#pref-size').inputValue(), 'large')
  await page.setViewportSize({ width: 320, height: 600 })
  assert(await preferences.evaluate(el => el.scrollWidth === el.clientWidth))
  await page.locator('#pref-preview').click()
  assert(await page.locator('#theme-picker').evaluate(el => el.scrollWidth === el.clientWidth))
  await page.screenshot({ path: join(screenshots, 'theme-small.png'), scale: 'css' })
  await page.evaluate(() => window.yingluoBack())
  assert(await preferences.isVisible())
  await page.locator('#pref-help').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(screenshots, 'small-settings.png'), scale: 'css' })
  await page.locator('#pref-transcript').click()
  assert.match(await page.locator('#pref-description').innerText(), /还没有/)
  await page.locator('#pref-detail [data-close]').click()
  await page.locator('#pref-export').click()
  const download = page.waitForEvent('download')
  await page.locator('#pref-confirm').click()
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.deepEqual(exported.sessions, [])
  assert.equal(exported.memory.fixed, '')
  const backup = { ...exported, memory: { enabled: false, fixed: '请用中文回答', entries: [
    { text: '喜欢简洁的例子' }, { text: '喜欢简洁的例子' }, { text: '长文本换行检查'.repeat(20) },
  ] } }
  const selectBackup = async data => {
    const selecting = page.waitForEvent('filechooser')
    await page.locator('#import-choose').click()
    await (await selecting).setFiles({ name: 'mobile-AI.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) })
  }
  await page.locator('#pref-import').click()
  await selectBackup({ format: 'mobile-ai.transcript.v1' })
  await page.getByText(/聊天记录文件不含记忆/).waitFor()
  assert(await page.locator('#import-confirm').isHidden())
  await page.screenshot({ path: join(screenshots, 'import-error.png'), scale: 'css' })
  await selectBackup(backup)
  await page.locator('#import-confirm').waitFor()
  assert.equal(await page.locator('#import-auto li').count(), 2)
  assert(await page.locator('#memory-import-dialog').evaluate(el => el.scrollWidth === el.clientWidth))
  await page.screenshot({ path: join(screenshots, 'import-small.png'), scale: 'css' })
  await page.evaluate(() => window.yingluoBack())
  assert(await preferences.isVisible())
  await page.locator('#pref-history').click()
  await preferences.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 360, height: 800 })
  await page.locator('#open-settings').click()
  await page.locator('.yingluo-model-settings[data-panel-state="open"]').waitFor()
  await page.getByRole('button', { name: 'Chat 记忆', exact: true }).click()
  await page.locator('#chat-memory[data-panel-state="open"]').waitFor()
  assert.equal(await page.locator('#memory-auto').inputValue(), '')
  await page.locator('#chat-memory [data-close]').click()
  await page.locator('#chat-memory').waitFor({ state: 'hidden' })
  await page.locator('#sidebar .sidebar-icon[data-close]').click()
  await page.locator('#sidebar').waitFor({ state: 'hidden' })
  await page.evaluate(origin => localStorage.setItem('yingluo.chat.settings.v2', JSON.stringify({ selection: { provider: 'fixture', model: 'fixture' }, profiles: {
    fixture: { api: 'openai-completions', baseURL: origin + '/v1', displayName: '测试模型', models: [{ id: 'fixture' }] },
  } })), origin)
  await page.reload()
  await page.locator('#prompt').fill('你好')
  await page.locator('#send').click()
  await page.getByRole('heading', { name: '测试回复', exact: true }).waitFor()
  await page.locator('.katex').first().waitFor()
  assert.equal(requests.length, 1)
  assert(requests[0].messages[0].content.startsWith('你是AI 助手。'))
  assert(!JSON.stringify(requests[0]).includes('绫音'))
  await page.screenshot({ path: join(screenshots, 'dark-chat.png') })
  await page.evaluate(() => {
    const key = 'yingluo.chat.history.v1'
    const history = JSON.parse(localStorage.getItem(key))
    history.sessions.push({ id: 'other', title: history.sessions[0].title, updatedAt: 1700000000000,
      messages: [{ role: 'user', text: '其他会话' }] })
    localStorage.setItem(key, JSON.stringify(history))
  })
  await page.reload()
  // Exercise the actual drawer with two different conversations, including a paused
  // release frame to catch a detached header, input bar or stale outgoing transcript.
  const openHistory = async () => {
    await page.locator('#open-sidebar').click()
    await page.locator('#sidebar[data-panel-state="open"]').waitFor()
  }
  const geometryOnSlide = () => page.evaluate(() => {
    const bounds = selector => document.querySelector(selector).getBoundingClientRect()
    return {
      seam: Math.abs(bounds('.app').left - bounds('#sidebar').right),
      left: bounds('.app').left,
      scale: bounds('.app').width / window.innerWidth,
      header: bounds('.topbar').left,
      composer: bounds('#composer').left,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }
  })
  await openHistory()
  const opened = await geometryOnSlide()
  assert(opened.scale < 1 && opened.scale > .9 && opened.seam < 1 && opened.overflow === 0, JSON.stringify(opened))
  await page.screenshot({ path: join(screenshots, 'history-open.png'), scale: 'css' })
  await page.locator('.sidebar-session:not([aria-current])').first().evaluate(button => {
    button.click()
    for (const el of document.querySelectorAll('.app, .drawer-mask, #sidebar, .sidebar-content')) {
      for (const animation of el.getAnimations()) {
        animation.pause()
        animation.currentTime = 48
      }
    }
  })
  const mid = await geometryOnSlide()
  assert(mid.left > 0 && mid.left < opened.left && mid.seam < 1, JSON.stringify(mid))
  assert(Math.abs(mid.header - mid.left) < 2 && mid.composer >= mid.left, JSON.stringify(mid))
  assert.match(await page.locator('#thread').innerText(), /其他会话/)
  await page.screenshot({ path: join(screenshots, 'history-return.png'), scale: 'css' })
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) if (animation.playState === 'paused') animation.play()
  })
  await page.locator('#sidebar').waitFor({ state: 'hidden' })
  assert.equal((await geometryOnSlide()).left, 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openHistory()
  assert.equal((await geometryOnSlide()).left, 0)
  await page.locator('.sidebar-session:not([aria-current])').first().click()
  await page.locator('#sidebar').waitFor({ state: 'hidden' })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByRole('heading', { name: '测试回复', exact: true }).waitFor()
  await openPreferences()
  for (const format of ['md', 'txt', 'json']) {
    await page.locator('#pref-transcript').click()
    assert.match(await page.locator('#export-scope option:checked').innerText(), /当前会话/)
    if (format === 'json') await page.locator('#export-scope').selectOption('')
    await page.locator('#transcript-form [value=' + format + ']').check()
    if (format === 'md') await page.screenshot({ path: join(screenshots, 'export-dialog.png'), scale: 'css' })
    const file = page.waitForEvent('download')
    await page.locator('#transcript-form [type=submit]').click()
    const saved = await file
    assert(saved.suggestedFilename().endsWith('.' + format))
    const content = await readFile(await saved.path(), 'utf8')
    assert.match(content, /你好[\s\S]*测试回复/)
    assert(!content.includes('memory'))
    assert.equal(content.includes('其他会话'), format === 'json')
    if (format === 'json') assert.equal(JSON.parse(content).sessions.length, 2)
  }
  await page.locator('#dark-mode').uncheck()
  await page.locator('#pref-preview').click()
  await page.locator('#pref-samples [data-palette=sky]').click()
  await page.locator('#sidebar').waitFor({ state: 'hidden' })
  assert.equal(await palette(), 'sky')
  await page.screenshot({ path: join(screenshots, 'sky-chat.png'), scale: 'css' })
  const composerGeometry = () => page.evaluate(() => ['.prompt-shell', '#attach', '#send'].map(selector => {
    const { x, width, height } = document.querySelector(selector).getBoundingClientRect()
    return [x, width, height]
  }))
  const geometry = await composerGeometry()
  const openEditor = async () => {
    await openPreferences()
    await page.locator('#pref-preview').click()
    await page.locator('#pref-samples [data-palette=custom]').click()
  }
  const inset = selector => page.locator(selector).evaluate(el => getComputedStyle(el, '::before').top)
  const backgroundImage = selector => page.locator(selector).evaluate(el => getComputedStyle(el).backgroundImage)
  const checkAccent = async () => {
    const styles = await page.evaluate(() => {
      const css = selector => getComputedStyle(document.querySelector(selector))
      const flat = ['.prompt-shell', '#preferences', '.pref-preview', '.pref-brand', '#modern-ui', '#open-preferences']
      return {
        backgrounds: flat.map(s => css(s).backgroundImage),
        border: css('.prompt-shell').backgroundColor,
        animation: css('.prompt-shell').animationName,
        action: css('#memory-form .action').backgroundImage,
        button: css('#memory-form .action').backgroundColor,
        settings: css('#preferences').backgroundColor,
        chat: css('body').backgroundColor,
        controls: ['#open-preferences', '.pref-header button', '#modern-ui'].map(s => css(s).backgroundColor),
        plane: css('#send use').fill,
      }
    })
    assert(styles.backgrounds.every(bg => bg === 'none'))
    assert.equal(styles.border, 'rgb(218, 177, 237)')
    assert.equal(styles.button, styles.border)
    assert.notEqual(styles.settings, styles.chat)
    assert(styles.controls.every(color => color === styles.border))
    assert.equal(styles.animation, 'none')
    assert.match(styles.plane, /^rgb/)
    assert.equal(styles.action, 'none')
  }
  const border = page.locator('#diy-width')
  await openEditor()
  assert.equal(await border.inputValue(), '4')
  assert.equal(await page.locator('#theme-editor [role=switch]').count(), 0)
  for (const id of ['primary', 'secondary']) {
    const colors = await page.locator('#diy-' + id + ' [data-color]').evaluateAll(nodes => nodes.map(node => node.dataset.color))
    if (id === 'primary') {
      for (const color of ['#ffffff', '#ff98bd', '#a8d8ff']) assert(colors.includes(color))
    } else {
      assert.deepEqual(colors, ['#ffffff', '#51bddf', '#ff98bd', '#c6a1ec', '#ffc28f'])
      const names = await page.locator('#diy-secondary [data-color]').evaluateAll(nodes => nodes.map(node => node.ariaLabel))
      assert.deepEqual(names, ['白色', '湖蓝', '粉红', '浅紫', '浅橙'])
    }
    for (const color of ['#94af84', '#d3b18c', '#84d4c7', '#d0e1bd', '#f1d3af']) assert(!colors.includes(color))
  }
  assert.equal(await backgroundImage('#diy-apply'), 'none')
  assert.equal(await backgroundImage('.diy-input'), 'none')
  await page.screenshot({ path: join(screenshots, 'diy.png'), scale: 'css' })
  await page.locator('#diy-primary [data-color="#ffffff"]').click()
  await page.getByRole('button', { name: '湖蓝', exact: true }).click()
  await page.screenshot({ path: join(screenshots, 'solid-preview.png'), scale: 'css' })
  await page.locator('#diy-primary [data-color="#7fabe7"]').click()
  assert.equal(await page.locator('.diy-input').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(81, 189, 223)')
  await page.locator('#diy-secondary .diy-wheel').click()
  await page.locator('#color-field').click()
  await page.locator('#color-hue').press('ArrowRight')
  await page.screenshot({ path: join(screenshots, 'diy-picker.png'), scale: 'css' })
  await page.locator('#color-hex').fill('123')
  assert(await page.locator('#color-apply').isDisabled())
  await page.locator('#color-hex').fill('#DAB1ED')
  await page.locator('#color-apply').click()
  for (const [key, width] of [['Home', '0px'], ['End', '8px'], ['ArrowLeft', '7.5px']]) {
    await border.press(key)
    assert.equal(await inset('.diy-input'), width)
  }
  await page.locator('#diy-dark').click()
  assert.equal(await backgroundImage('#diy-apply'), 'none')
  assert.equal(await page.locator('.diy-input').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(218, 177, 237)')
  assert.equal(await backgroundImage('.diy-input'), 'none')
  await page.screenshot({ path: join(screenshots, 'accent-preview.png'), scale: 'css' })
  assert.equal(await palette(), 'sky')
  await page.locator('#diy-apply').click()
  await page.locator('#sidebar').waitFor({ state: 'hidden' })
  assert.equal(await palette(), 'custom')
  await checkAccent()
  assert.equal(await inset('.prompt-shell'), '7.5px')
  assert.deepEqual(await composerGeometry(), geometry)
  await page.screenshot({ path: join(screenshots, 'diy-chat.png'), scale: 'css' })
  await page.reload()
  await page.waitForSelector('body[data-palette=custom][data-ds-dark-theme]')
  assert.equal(await inset('.prompt-shell'), '7.5px')
  await checkAccent()
  await page.setViewportSize({ width: 320, height: 600 })
  await openPreferences()
  const checkBars = async token => {
    const expected = await page.locator('body').evaluate((el, name) => getComputedStyle(el).getPropertyValue(name).trim(), token)
    assert.equal(await page.locator('meta[name=theme-color]').getAttribute('content'), expected)
  }
  await checkBars('--diy-settings')
  await page.screenshot({ path: join(screenshots, 'accent-settings-dark.png'), scale: 'css' })
  await page.locator('#pref-preview').click()
  await page.locator('#pref-samples [data-palette=custom]').click()
  assert.equal(await page.locator('#diy-secondary button').first().textContent(), '#DAB1ED')
  assert.equal(await border.inputValue(), '7.5')
  await page.screenshot({ path: join(screenshots, 'diy-small.png'), scale: 'css' })
  assert(await page.locator('.diy-body').evaluate(el => el.scrollWidth === el.clientWidth))
  await page.locator('#diy-reset').click()
  await page.locator('#theme-editor [data-close]').click()
  assert.equal(await inset('.prompt-shell'), '7.5px')
  await page.setViewportSize({ width: 360, height: 800 })
  await page.locator('#pref-samples [data-palette=custom]').click()
  assert.equal(await border.inputValue(), '7.5')
  await border.press('Home')
  await page.locator('#diy-light').click()
  await page.locator('#diy-apply').click()
  await page.locator('#sidebar').waitFor({ state: 'hidden' })
  assert.equal(await inset('.prompt-shell'), '0px')
  await checkAccent()
  assert.deepEqual(await composerGeometry(), geometry)
  await checkBars('--chat-bg')
  await page.screenshot({ path: join(screenshots, 'diy-light.png'), scale: 'css' })
  const historyBefore = await page.evaluate(() => localStorage.getItem('yingluo.chat.history.v1'))
  await openPreferences()
  await checkBars('--diy-settings')
  await page.screenshot({ path: join(screenshots, 'accent-settings-light.png'), scale: 'css' })
  await page.locator('#pref-memory').click()
  await page.locator('#chat-memory[data-panel-state="open"]').waitFor()
  await page.locator('#memory-import').click()
  await selectBackup(backup)
  await page.locator('#import-confirm').waitFor()
  await page.screenshot({ path: join(screenshots, 'import-light.png'), scale: 'css' })
  await page.locator('#import-confirm').click()
  assert.match(await page.locator('#import-status').innerText(), /导入成功/)
  await page.locator('#memory-import-dialog [data-close]').click()
  assert.equal(await page.locator('#memory-fixed').inputValue(), backup.memory.fixed)
  assert(await page.locator('#memory-enabled').isChecked())
  assert.equal(await page.evaluate(() => localStorage.getItem('yingluo.chat.history.v1')), historyBefore)
  await page.locator('#chat-memory [data-close]').click()
  await page.locator('#chat-memory').waitFor({ state: 'hidden' })
  await page.locator('#pref-export').click()
  const saving = page.waitForEvent('download')
  await page.locator('#pref-confirm').click()
  const fullBackup = JSON.parse(await readFile(await (await saving).path(), 'utf8'))
  assert.equal(fullBackup.memory.entries.length, 2)
  await page.reload()
  await openPreferences()
  await page.locator('#pref-import').click()
  await selectBackup(fullBackup)
  await page.getByText(/没有可新增的记忆/).waitFor()
  assert(await page.locator('#import-confirm').isHidden())
  await page.locator('#memory-import-dialog [data-close]').click()
  await page.locator('#pref-history').click()
  await preferences.waitFor({ state: 'hidden' })
  await page.evaluate(() => window.yingluoBack())
  await page.locator('#sidebar').waitFor({ state: 'hidden' })
  await page.locator('#quick-new-session').click()
  await page.locator('#work-mode').click()
  await page.getByRole('button', { name: '开始配对', exact: true }).click()
  await page.locator('#work-settings[data-panel-state="open"]').waitFor()
  assert.deepEqual(artworkRequests, [])
  assert.deepEqual(errors, [])
  console.log('PASS: packaged mobile-AI branding / settings / neutral Chat memory prompt / streamed Markdown / Work entry. Screenshots: ' + screenshots)
} finally {
  await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve))
}
