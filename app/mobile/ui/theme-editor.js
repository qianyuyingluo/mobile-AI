const presets = {
  primary: ['#ffffff', '#ff98bd', '#e397b7', '#a8d8ff', '#7fabe7', '#b19ae3'],
  secondary: ['#ffffff', '#51bddf', '#ff98bd', '#c6a1ec', '#ffc28f'],
}
const accentNames = ['白色', '湖蓝', '粉红', '浅紫', '浅橙']
const colorPattern = /^#[0-9a-f]{6}$/i
const defaults = { primary: '#e397b7', secondary: '#c6a1ec', width: 4, radius: 22, glow: 45, dark: false }
const clamp = (value, limit = 1) => Math.max(0, Math.min(value, limit))
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const hex = channels => '#' + channels.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')
function mix(base, tint, ratio) {
  const target = rgb(tint)
  return hex(rgb(base).map((c, i) => c + (target[i] - c) * ratio))
}

export function customTheme(saved) {
  const theme = { ...defaults }
  for (const key of Object.keys(presets)) {
    if (typeof saved?.[key] === 'string' && colorPattern.test(saved[key])) theme[key] = saved[key].toLowerCase()
  }
  for (const [key, max] of Object.entries({ width: 8, radius: 32, glow: 100 })) {
    if (Number.isFinite(saved?.[key])) theme[key] = clamp(saved[key], max)
  }
  theme.dark = saved?.dark === true
  return theme
}

function luminance(color) {
  const [r, g, b] = rgb(color).map(channel => {
    const c = channel / 255
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4
  })
  return .2126 * r + .7152 * g + .0722 * b
}

// Keep the background as a concrete hex color for the Android system bars.
export function paintCustomTheme(element, theme, dark) {
  // Keep the secondary key for themes saved before it became the accent.
  const { primary, secondary: accent, width, radius, glow } = theme
  const accentLight = luminance(accent)
  const faintBorder = dark ? accentLight < .07 : accentLight > .82
  // Keep the border exact. Adjust icons only when they blend into the field.
  const control = color => {
    const [r, g, b] = rgb(color)
    const brightness = .299 * r + .587 * g + .114 * b
    if (dark && brightness < 110) return mix(color, '#ffffff', (110 - brightness) / (255 - brightness))
    if (!dark && brightness > 190) return mix(color, '#000000', (brightness - 190) / brightness)
    return color
  }
  const subtle = dark ? luminance(primary) < .07 : luminance(primary) > .82
  const bubble = mix(dark ? '#242230' : '#ffffff', primary, dark ? .24 : .32)
  const colors = {
    edge: faintBorder ? (dark ? '#ffffff33' : '#1817282b') : 'transparent',
    icon: control(accent),
    label: accentLight >= .18 ? '#000000' : '#ffffff',
    // Settings use the accent independently of the chat canvas.
    settings: mix(dark ? '#10101b' : '#ffffff', accent, dark ? .17 : .26),
    panel: mix(dark ? '#252532' : '#ffffff', accent, dark ? .115 : .055),
    'settings-ink': mix(dark ? '#ffffff' : '#141421', accent, dark ? .08 : .14),
    bg: mix(dark ? '#151522' : '#ffffff', primary, dark ? .09 : .085),
    ink: mix(dark ? '#ffffff' : '#181728', primary, dark ? .1 : .22),
    bubble: subtle ? mix(bubble, dark ? '#ffffff' : '#181728', .075) : bubble,
    field: dark ? mix('#212130', primary, .08) : '#ffffff',
    primary, secondary: accent, radius: radius + 'px', width: width + 'px', glow: glow + '%',
    blur: glow * .32 + 'px',
  }
  for (const [key, value] of Object.entries(colors)) element.style.setProperty('--diy-' + key, value)
}

function toHSV(color) {
  const [r, g, b] = rgb(color).map(c => c / 255)
  const v = Math.max(r, g, b)
  const d = v - Math.min(r, g, b)
  const sector = !d ? 0 : v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d
  return { h: (sector * 60 + 360) % 360, s: v ? d / v : 0, v }
}

function fromHSV({ h, s, v }) {
  return hex([5, 3, 1].map(n => {
    const k = (n + h / 60) % 6
    return 255 * v * (1 - s * clamp(Math.min(k, 4 - k)))
  }))
}

const $ = id => document.getElementById(id)
function mountColorPicker(onPick) {
  const picker = $('color-picker')
  const field = $('color-field')
  const hue = $('color-hue')
  const code = $('color-hex')
  const apply = $('color-apply')
  let key, hsv
  function paint(updateCode = true) {
    const color = fromHSV(hsv)
    picker.style.setProperty('--picked-color', color)
    field.style.backgroundColor = 'hsl(' + hsv.h + ' 100% 50%)'
    field.firstElementChild.style.left = hsv.s * 100 + '%'
    field.firstElementChild.style.top = (1 - hsv.v) * 100 + '%'
    hue.value = Math.round(hsv.h)
    if (updateCode) code.value = color.toUpperCase()
    apply.disabled = false
  }
  function pickPoint(event) {
    const box = field.getBoundingClientRect()
    hsv.s = clamp((event.clientX - box.left) / box.width)
    hsv.v = 1 - clamp((event.clientY - box.top) / box.height)
    paint()
  }
  field.onpointerdown = event => {
    if (!event.isPrimary) return
    field.setPointerCapture(event.pointerId)
    pickPoint(event)
  }
  field.onpointermove = event => {
    if (field.hasPointerCapture(event.pointerId)) pickPoint(event)
  }
  hue.oninput = () => { hsv.h = hue.valueAsNumber; paint() }
  code.oninput = () => {
    if (!code.validity.valid) { apply.disabled = true; return }
    hsv = toHSV('#' + code.value.replace(/^#/, ''))
    paint(false)
  }
  code.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) apply.click()
  }
  apply.onclick = () => {
    onPick(key, fromHSV(hsv))
    picker.close()
  }
  return (target, color) => {
    key = target
    hsv = toHSV(color)
    $('color-title').textContent = target === 'primary' ? '选择主色' : '选择重点色'
    paint()
    picker.showModal()
    picker.scrollTop = 0
  }
}

export function mountThemeEditor(save) {
  const editor = $('theme-editor')
  let draft
  const select = (key, color) => { draft[key] = color; render() }
  const pick = mountColorPicker(select)
  for (const [key, colors] of Object.entries(presets)) {
    const row = $('diy-' + key)
    const group = row.querySelector('[role="group"]')
    for (const [index, color] of colors.entries()) {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('aria-label', key === 'secondary' ? accentNames[index] : color)
      button.style.setProperty('--swatch', color)
      button.dataset.color = color
      button.onclick = () => select(key, color)
      group.append(button)
    }
    const custom = document.createElement('button')
    custom.type = 'button'
    custom.className = 'diy-wheel'
    custom.setAttribute('aria-label', key === 'primary' ? '自定义主色' : '自定义重点色')
    custom.onclick = row.querySelector('button').onclick = () => pick(key, draft[key])
    group.append(custom)
  }
  const sliders = ['width', 'radius', 'glow']
  for (const key of sliders) {
    const input = $('diy-' + key)
    input.oninput = () => { draft[key] = input.valueAsNumber; render() }
  }
  $('diy-light').onclick = () => { draft.dark = false; render() }
  $('diy-dark').onclick = () => { draft.dark = true; render() }
  $('diy-reset').onclick = () => { draft = { ...defaults }; render() }
  $('diy-apply').onclick = () => { editor.close(); save(draft) }

  function render() {
    paintCustomTheme(editor, draft, draft.dark)
    for (const [key, colors] of Object.entries(presets)) {
      const row = $('diy-' + key)
      row.querySelector('button').textContent = draft[key].toUpperCase()
      row.style.setProperty('--chosen', draft[key])
      for (const swatch of row.querySelectorAll('[role="group"] button')) {
        const selected = swatch.dataset.color ? swatch.dataset.color === draft[key] : !colors.includes(draft[key])
        swatch.setAttribute('aria-pressed', String(selected))
      }
    }
    for (const key of sliders) {
      const input = $('diy-' + key)
      input.value = draft[key]
      input.previousElementSibling.value = draft[key] + (key === 'glow' ? '%' : ' px')
    }
    $('diy-light').setAttribute('aria-pressed', String(!draft.dark))
    $('diy-dark').setAttribute('aria-pressed', String(draft.dark))
  }
  return (theme, dark) => {
    draft = { ...theme, dark }
    render()
    editor.showModal()
    editor.querySelector('.diy-body').scrollTop = 0
  }
}
