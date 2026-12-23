import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.window = {}
const { exportTranscript } = await import('./ui/chat-export.js')
const redact = s => s.replaceAll('private-key', '••••')
const sessions = [{
  title: '旅行计划 private-key', updatedAt: 1735689600000,
  versions: { old: 'sensitive' },
  messages: [
    { role: 'system', text: 'sensitive' },
    { role: 'user', text: '路线 🌲', attachments: [{ name: '地图.png', data: 'sensitive' }] },
    { role: 'assistant', text: '第一站\n$E=mc^2$', reasoning: '思路 private-key', streaming: true,
      nativeReply: { content: 'sensitive' }, memoryNotice: 'sensitive',
      sources: [{ title: '景区', url: 'https://example.org' }, { url: 'javascript:sensitive' }] },
  ],
}, { title: '第二个会话', messages: [{ role: 'user', text: '你好' }] }]

test('chat JSON contains only readable messages, without secrets, images, prior branches or hidden reasoning', () => {
  const output = exportTranscript(sessions, 'json', false, redact)
  const { sessions: records } = JSON.parse(output)
  assert.doesNotMatch(output, /private-key|sensitive|思路|reasoning|memory/)
  assert.equal(records.length, 2)
  assert.equal(records[0].messages.length, 2)
  assert.deepEqual(records[0].messages[0].attachments, ['地图.png'])
  assert.equal(records[0].messages[1].incomplete, true)
  assert.deepEqual(records[0].messages[1].sources, [{ title: '景区', url: 'https://example.org' }])
})

for (const format of ['md', 'txt']) {
  test(format + ' exports preserve the active conversation and include reasoning only by choice', () => {
    const output = exportTranscript(sessions, format, true, redact)
    assert.match(output, /路线 🌲[\s\S]*地图.png[\s\S]*思路 ••••[\s\S]*第一站[\s\S]*景区[\s\S]*第二个会话/)
    assert(output.includes('$E=mc^2$'))
    assert.equal(output.startsWith('# '), format === 'md')
    assert.doesNotMatch(output, /private-key|sensitive/)
    assert.doesNotMatch(exportTranscript(sessions, format, false, redact), /思路/)
  })
}
