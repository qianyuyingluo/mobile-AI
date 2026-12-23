import { mountThemeEditor, customTheme, paintCustomTheme } from './theme-editor.js'
import { exportTranscript } from './chat-export.js'
import { brand } from './brand.js'

const icons = {
  back: 'M20 12H4m7-7-7 7 7 7',
  spark: 'M10 5Q11 13 18 14Q11 15 10 22Q9 15 2 14Q9 13 10 5ZM19 2Q19 6 23 6Q19 6 19 10Q19 6 15 6Q19 6 19 2Z',
  palette: 'M12 22A10 10 0 1 1 22 12Q22 16 18 16H15Q12 16 14 19Q15 22 12 22ZM6 11h.7M9 7h.7M14 6h.7M18 10h.7',
  layout: 'M4 3h16q1 0 1 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 1-2ZM3 9h18M9 9v12',
  moon: 'M9 3A9.5 9.5 0 1 0 21 15A9.5 9.5 0 0 1 9 3Z',
  screen: 'M5 4h14q3 0 3 3v9q0 2-3 2H5q-3 0-3-2V7q0-3 3-3ZM12 18v3m-4 0h8',
  font: 'M1 19 6.5 5 12 19M3 14h7M22 10v9m0-4.5a4 4.5 0 1 0 0 .01',
  bot: 'M12 7V4m-1-1a1 1 0 1 0 2 0 1 1 0 1 0-2 0ZM7 7h10q4 0 4 4v6q0 4-4 4H7q-4 0-4-4v-6q0-4 4-4ZM1 12v4m22-4v4M8 12v1m8-1v1m-6 4h4',
  thought: 'M7 17C1 17 0 10 4 8Q4 3 10 4Q15 0 19 6C25 8 22 17 17 17L16 21 12 17ZM8 10h.3m3.7 0h.3M16 10h.3',
  layers: 'M2 7 12 2 22 7 12 12ZM2 12l10 5 10-5M2 17l10 5 10-5',
  bell: 'M5 10a7 7 0 0 1 14 0q0 5 2 7v1H3v-1q2-2 2-7ZM10 21q2 2 4 0',
  phone: 'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM11 19h2',
  shield: 'M12 2 21 6v5q0 7-9 11Q3 18 3 11V6ZM8 12l3 3 5-6',
  chat: 'M6 4h12q4 0 4 4v7q0 3-4 3H10l-5 4v-4q-3 0-3-3V8q0-4 4-4ZM7 11h.5m4.5 0h.5m4.5 0h.5',
  brush: 'M12 9l6-6a2 2 0 0 1 3 3l-6 6M11 8l5 5-4 8Q5 20 2 13ZM7 11l7 6',
  upload: 'M12 15V2m-6 6 6-6 6 6M3 15v5h18v-5',
  download: 'M12 2v13m-6-6 6 6 6-6M3 15v5h18v-5',
  info: 'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0ZM11 11h1v6m-1 0h2m-1-10v.4',
  help: 'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0ZM9 9a3 3 0 1 1 5 2q-2 1-2 3m0 3v.3',
}

export function mountPreferences({ read, store, openModelSettings, openMemory, exportData, chatHistory, redact, showHistory }) {
  const $ = id => document.getElementById(id)
  const native = window.YingluoNative
  const page = $('preferences')
  const detail = $('pref-detail')
  const sidebar = $('sidebar')
  const theme = sidebar.querySelector('.theme-preference:not(#legacy-ui-row)')
  theme.dataset.icon = 'moon'
  const version = brand.version ? 'v' + brand.version : '网页版'
  $('pref-name').textContent = brand.name
  $('pref-version').querySelector('span').textContent = version

  for (const el of [theme, ...page.querySelectorAll('[data-icon]')]) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', icons[el.dataset.icon])
    svg.append(path)
    el.prepend(svg)
  }

  function describe(title, description, confirm, action) {
    $('pref-heading').textContent = title
    $('pref-description').textContent = description
    $('pref-confirm').hidden = !confirm
    $('pref-confirm').textContent = confirm || ''
    $('pref-confirm').onclick = () => { detail.close(); action() }
    detail.showModal()
  }

  // Keep the classic mode independent of explicit theme choices in the new UI.
  const legacyKey = 'mobile-ai.dark-mode.v1'
  const appearanceKey = 'mobile-ai.appearance.v1'
  const system = matchMedia('(prefers-color-scheme: dark)')
  let legacyDark = read(legacyKey, null)
  const saved = read(appearanceKey, null)
  let modernDark = saved ? saved.dark : legacyDark
  let custom = customTheme(saved?.custom)
  let useCustom = saved?.useCustom === true
  const themes = [
    ['default', '默认', 'Default', '纯白背景'],
    ['custom', '自定义', 'DIY', '编辑主题'],
    ['sakura', '樱落', 'Sakura', '樱花粉 · 温柔可爱'],
    ['moonlight', '月夜', 'Moonlight', '深紫星空 · 夜间阅读'],
    ['wisteria', '绫紫', 'Wisteria', '淡紫藤花 · 优雅安静'],
    ['sky', '晴空', 'Blue Sky', '天空蓝 · 清新通透'],
    ['matcha', '抹茶', 'Matcha', '草木绿 · 自然治愈'],
    ['cream', '奶油', 'Cream', '暖米白 · 日系阅读'],
  ]
  let light = themes.some(([id]) => id === saved?.light && id !== 'moonlight' && id !== 'custom') ? saved.light : 'default'
  const picker = $('theme-picker')
  const samples = $('pref-samples')
  function selectTheme(dark) {
    changeTheme(dark)
    picker.close()
    page.close()
    sidebar.close()
  }
  const editTheme = mountThemeEditor(next => {
    custom = next
    useCustom = true
    selectTheme(next.dark)
  })
  for (const [id, name, english, description] of themes) {
    const button = $('theme-sample').content.firstElementChild.cloneNode(true)
    button.dataset.palette = id
    button.querySelector('strong').textContent = name
    button.querySelector('[lang]').textContent = english
    button.querySelector('.sample-description').textContent = description
    button.onclick = () => {
      if (!$('modern-ui').checked) return
      if (id === 'custom') return editTheme(custom, useCustom ? $('dark-mode').checked : custom.dark)
      useCustom = false
      if (id !== 'moonlight') light = id
      selectTheme(id === 'moonlight')
    }
    samples.append(button)
  }
  $('pref-preview').onclick = () => {
    picker.showModal()
    picker.scrollTop = 0
  }
  function applyTheme() {
    const modern = $('modern-ui').checked
    const preference = modern ? modernDark : legacyDark
    const follow = typeof preference !== 'boolean'
    const dark = follow ? system.matches : preference
    const palette = useCustom ? 'custom' : dark ? 'moonlight' : light
    if (modern && useCustom) paintCustomTheme(document.body, custom, dark)
    paintCustomTheme(samples.querySelector('[data-palette="custom"]'), custom, custom.dark)
    $('dark-mode').checked = dark
    $('system-theme').checked = follow
    document.body.toggleAttribute('data-ds-dark-theme', dark)
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    document.body.toggleAttribute('data-tinted', modern && palette !== 'default')
    if (modern) {
      document.body.dataset.palette = palette
      for (const button of samples.children) {
        const selected = button.dataset.palette === palette
        button.setAttribute('aria-pressed', String(selected))
        if (selected) $('pref-current-theme').textContent = button.querySelector('.sample-name').textContent
      }
    } else {
      delete document.body.dataset.palette
    }
    syncSystemBars()
  }
  function syncSystemBars() {
    const dark = $('dark-mode').checked
    const palette = document.body.dataset.palette
    const token = palette === 'custom' && page.open ? '--diy-settings' : '--chat-bg'
    const background = palette ? getComputedStyle(document.body).getPropertyValue(token).trim()
      : dark ? '#151517' : '#ffffff'
    document.querySelector('meta[name="theme-color"]').content = background
    native?.setThemeColors?.(dark, parseInt(background.slice(1), 16))
  }
  function changeTheme(value) {
    if ($('modern-ui').checked) {
      modernDark = value
      store(appearanceKey, { light, dark: value, custom, useCustom })
    } else {
      legacyDark = value
      store(legacyKey, value)
    }
    applyTheme()
  }
  $('dark-mode').onchange = event => changeTheme(event.target.checked)
  $('system-theme').onchange = event => changeTheme(event.target.checked ? null : $('dark-mode').checked)
  system.addEventListener('change', applyTheme)

  const uiKey = 'mobile-ai.modern-ui.v1'
  const supportsLive = Boolean(native?.supportsReplyLiveUpdate?.())
  function setLayout(modern) {
    $('modern-ui').checked = modern
    applyTheme()
    $('legacy-ui').checked = modern
    $('legacy-ui-row').hidden = modern
    $('legacy-export').hidden = modern
    $('open-preferences').hidden = !modern
    $('sidebar-brand').setAttribute('aria-label', modern ? '打开设置' : '收起会话侧边栏')
    $('sidebar-brand').onclick = modern ? open : () => sidebar.close()
    $('oppo-live-updates').hidden = modern || !supportsLive
    theme.classList.toggle('pref-row', modern)
    if (modern) $('pref-theme').append(theme)
    else {
      $('legacy-ui-row').after(theme)
      if (page.open) page.close()
    }
  }
  setLayout(read(uiKey, true))
  function open() {
    page.show()
    syncSystemBars()
    sidebar.inert = true
    page.querySelector('.pref-content').scrollTop = 0
  }
  for (const toggle of [$('modern-ui'), $('legacy-ui')]) {
    toggle.onchange = () => {
      if (!toggle.checked) store(appearanceKey, { light, dark: modernDark, custom, useCustom })
      store(uiKey, toggle.checked)
      setLayout(toggle.checked)
      if (toggle.checked) open()
    }
  }
  $('open-preferences').onclick = open
  page.onclose = () => {
    syncSystemBars()
    sidebar.inert = false
    if (sidebar.open) ($('modern-ui').checked ? $('open-preferences') : $('legacy-ui')).focus({ preventScroll: true })
  }
  page.onkeydown = event => {
    if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); page.close() }
  }

  $('pref-model').onclick = openModelSettings
  $('pref-memory').onclick = openMemory
  $('pref-history').onclick = () => { page.close(); showHistory() }
  const sizeKey = 'mobile-ai.font-size.v1'
  const size = $('pref-size')
  size.value = read(sizeKey, 'normal')
  if (!size.value) size.value = 'normal'
  const applySize = () => { document.body.dataset.chatSize = size.value }
  size.onchange = () => { store(sizeKey, size.value); applySize() }
  applySize()
  const thoughtKey = 'mobile-ai.show-reasoning.v1'
  const thought = $('pref-thought')
  thought.checked = read(thoughtKey, true)
  const applyThought = () => document.body.toggleAttribute('data-hide-reasoning', !thought.checked)
  thought.onchange = () => { store(thoughtKey, thought.checked); applyThought() }
  applyThought()

  $('pref-notifications').hidden = !native?.openNotifications && !supportsLive
  const live = $('pref-live')
  live.closest('label').hidden = !supportsLive
  live.checked = read('mobile-ai.reply-live.v1', true)
  native?.setReplyLiveEnabled?.(live.checked)
  live.onchange = () => {
    native?.setReplyLiveEnabled?.(live.checked)
    store('mobile-ai.reply-live.v1', live.checked)
    if (live.checked) native.openReplySettings()
  }
  $('pref-alerts').onclick = () => native.openNotifications ? native.openNotifications() : native.openReplySettings()
  $('pref-cache').hidden = !native?.clearWebCache
  $('pref-cache').onclick = () => describe('清理缓存', '仅清理网页资源缓存，聊天记录、记忆和设置都会保留。', '清理', () => native.clearWebCache())
  function saveFile(format, generate) {
    try {
      const data = generate()
      if (native?.exportChats) return native.exportChats(data, format)
      const types = { backup: 'application/json', json: 'application/json', md: 'text/markdown', txt: 'text/plain' }
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([data], { type: types[format] + ';charset=utf-8' }))
      const backup = format === 'backup'
      const prefix = backup ? 'mobile-AI-' : 'mobile-AI-chats-'
      link.download = prefix + new Date().toISOString().slice(0, 10) + '.' + (backup ? 'json' : format)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch {
      describe('导出失败', '无法生成文件，请稍后重试。')
    }
  }
  $('pref-export').onclick = () => describe('导出数据', '文件包含本机聊天记录和长期记忆，未加密，请妥善保管。',
    '导出 JSON', () => saveFile('backup', exportData))

  const transcript = $('transcript-export')
  const scope = $('export-scope')
  function availableChats() {
    return chatHistory().sessions.filter(s => s.messages.length)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
  }
  $('legacy-export').onclick = $('pref-transcript').onclick = () => {
    const sessions = availableChats()
    if (!sessions.length) return describe('导出聊天记录', '本机还没有可导出的聊天记录。')
    const { selected } = chatHistory()
    $('transcript-form').reset()
    scope.replaceChildren(new Option('全部聊天（' + sessions.length + ' 个会话）', ''))
    const titles = sessions.map(s => redact(s.title || '未命名会话'))
    const counts = new Map()
    for (const title of titles) counts.set(title, (counts.get(title) || 0) + 1)
    sessions.forEach((session, index) => {
      const current = session.id === selected
      const name = titles[index]
      const date = counts.get(name) > 1 && session.updatedAt
        ? ' · ' + new Date(session.updatedAt).toLocaleString('zh-CN') : ''
      scope.add(new Option((current ? '当前会话 · ' : '') + name + date, session.id, false, current))
    })
    transcript.showModal()
  }
  $('transcript-form').onsubmit = event => {
    event.preventDefault()
    const sessions = availableChats().filter(s => !scope.value || s.id === scope.value)
    const format = new FormData(event.currentTarget).get('format')
    transcript.close()
    if (!sessions.length) return describe('导出聊天记录', '所选会话已不存在，请重新选择。')
    saveFile(format, () => exportTranscript(sessions, format, $('export-thought').checked, redact))
  }
  $('pref-about').onclick = $('pref-version').onclick = () => describe(brand.name, version + '\n聊天记录和长期记忆保存在本机。')
  $('pref-help').onclick = () => describe('使用帮助', '在「模型设置」里配置模型提供商和密钥。点击输入框旁的蓝点，可调整思考强度和联网搜索。\n\n换机前在「导出数据」中保存 JSON 备份，再到新手机的「导入记忆」中选择备份并确认合并。聊天记录不会一起导入。')
}
