import { feedbackResourceUri } from '../../../shared/mcp-feedback'
import { feedbackInstruction } from '../../feedback/notice'

export default defineMcpResource({
  enabled: () => Boolean(feedbackInstruction()),
  name: 'Обратная связь MCP JS SDK',
  uri: feedbackResourceUri,
  metadata: { mimeType: 'text/plain' },
  handler(uri: URL) {
    const instruction = feedbackInstruction()
    if (!instruction) throw new Error('Сбор отзывов выключен')
    return { contents: [{ uri: uri.href, mimeType: 'text/plain', text: instruction }] }
  }
})
