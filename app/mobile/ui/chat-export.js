import { sourceUrl } from './provider-search.js'

// Export only the conversation the user can read. Never serialize provider replay
// blocks, inactive edit branches, image data, credentials or the memory store.
export function exportTranscript(sessions, format, includeReasoning, redact) {
  const clean = value => typeof value === 'string' ? redact(value) : ''
  const records = sessions.map(session => ({
    title: clean(session.title) || '未命名会话',
    updatedAt: session.updatedAt,
    messages: session.messages.filter(m => m.role === 'user' || m.role === 'assistant').map(m => {
      const message = { role: m.role, text: clean(m.text) }
      if (m.interrupted || m.streaming) message.incomplete = true
      if (includeReasoning && m.role === 'assistant' && m.reasoning) message.reasoning = clean(m.reasoning)
      if (m.attachments?.length) message.attachments = m.attachments.map(file => clean(file.name) || '未命名附件')
      if (m.sources?.length) message.sources = m.sources.filter(s => sourceUrl(s.url))
        .map(s => ({ title: clean(s.title), url: clean(s.url) }))
      return message
    }),
  }))
  if (format === 'json') return JSON.stringify({
    format: 'mobile-ai.transcript.v1', exportedAt: new Date().toISOString(), sessions: records,
  }, null, 2)

  const md = format === 'md'
  return records.map(session => {
    const parts = [(md ? '# ' : '') + session.title.replace(/[\r\n]+/g, ' ')]
    if (session.updatedAt) parts.push('最后更新于 ' + new Date(session.updatedAt).toLocaleString('zh-CN'))
    for (const m of session.messages) {
      const name = m.role === 'user' ? '我' : 'AI'
      parts.push((md ? '## ' : '') + name + (m.incomplete ? '（未完成）' : ''))
      if (m.reasoning) parts.push((md ? '### ' : '') + '思考内容', m.reasoning, (md ? '### ' : '') + '回复')
      if (m.text) parts.push(m.text)
      if (m.attachments) parts.push('附件：' + m.attachments.join('、'))
      if (m.sources?.length) parts.push('参考来源\n' + m.sources.map(s => '- ' + s.title + ' ' + s.url).join('\n'))
    }
    return parts.join('\n\n')
  }).join('\n\n---\n\n') + '\n'
}
