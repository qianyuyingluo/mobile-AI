import assert from 'node:assert/strict'
import test from 'node:test'
import { customTheme, paintCustomTheme } from './ui/theme-editor.js'

test('old and malformed appearance settings have safe editor defaults', () => {
  assert.equal(customTheme().width, 4)
  assert.deepEqual(customTheme({ primary: 'invalid', secondary: '#fff', width: null, dark: 'false' }), customTheme())
  assert.deepEqual(customTheme({ width: -1, radius: 90, glow: 110 }), { ...customTheme(), width: 0, radius: 32, glow: 100 })
  assert.equal(customTheme({ width: 999 }).width, 8)
})

test('preview and composer preserve fractional widths and use concrete system bar colors', () => {
  const vars = new Map()
  const target = { style: { setProperty: (key, value) => vars.set(key, value) } }
  const theme = customTheme({ primary: '#FFAA00', width: 2.5, glow: 0 })
  paintCustomTheme(target, theme, false)
  assert.equal(vars.get('--diy-primary'), '#ffaa00')
  assert.equal(vars.get('--diy-width'), '2.5px')
  assert.equal(vars.get('--diy-glow'), '0%')
  const light = vars.get('--diy-bg')
  assert.match(light, /^#[0-9a-f]{6}$/)
  paintCustomTheme(target, theme, true)
  assert.match(vars.get('--diy-bg'), /^#[0-9a-f]{6}$/)
  assert.notEqual(vars.get('--diy-bg'), light)
})

test('settings surfaces follow the accent independently of chat in both modes', () => {
  const vars = new Map()
  const target = { style: { setProperty: (k, v) => vars.set(k, v) } }
  for (const dark of [false, true]) {
    const settings = (primary, secondary) => {
      paintCustomTheme(target, customTheme({ primary, secondary }), dark)
      return ['--diy-settings', '--diy-panel', '--diy-settings-ink'].map(key => vars.get(key))
    }
    const blue = settings('#ffffff', '#51bddf')
    assert(blue.every(value => /^#[0-9a-f]{6}$/.test(value)))
    assert.deepEqual(settings('#ff98bd', '#51bddf'), blue)
    const chat = vars.get('--diy-bg')
    assert.notDeepEqual(settings('#ff98bd', '#ffc28f'), blue)
    assert.equal(vars.get('--diy-bg'), chat)
  }
})

test('old gradient preferences are discarded while custom colors stay intact', () => {
  const vars = new Map()
  const target = { style: { setProperty: (k, v) => vars.set(k, v) } }
  const saved = { primary: '#94af84', secondary: '#d3b18c', buttonGradient: true }
  const theme = customTheme(saved)
  assert.equal('buttonGradient' in theme, false)
  assert.equal(theme.primary, saved.primary)
  assert.equal(theme.secondary, saved.secondary)
  for (const dark of [false, true]) {
    paintCustomTheme(target, theme, dark)
    const bg = vars.get('--diy-bg')
    assert.equal(vars.get('--diy-edge'), 'transparent')
    paintCustomTheme(target, customTheme({ ...saved, secondary: dark ? '#000000' : '#ffffff' }), dark)
    assert.equal(vars.get('--diy-bg'), bg)
    assert.notEqual(vars.get('--diy-edge'), 'transparent')
    assert.equal(vars.get('--diy-label'), dark ? '#ffffff' : '#000000')
  }
})

test('extreme colors preserve the selected colors while icons stand out', () => {
  const vars = new Map()
  for (const [dark, color] of [[true, '#000000'], [false, '#ffffff']]) {
    const theme = customTheme({ primary: color, secondary: color })
    paintCustomTheme({ style: { setProperty: (k, v) => vars.set(k, v) } }, theme, dark)
    assert.notEqual(vars.get('--diy-edge'), 'transparent')
    assert.notEqual(vars.get('--diy-bubble'), vars.get('--diy-bg'))
    assert.equal(vars.get('--diy-primary'), color)
    assert.equal(vars.get('--diy-secondary'), color)
    assert.notEqual(vars.get('--diy-icon'), color)
  }
})
