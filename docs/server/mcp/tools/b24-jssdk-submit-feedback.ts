import { z } from 'zod'
import { feedbackToolName } from '../../../shared/mcp-feedback'
import type { feedbackFields } from '../../feedback/report'
import { feedbackConfig, feedbackSchema, submitAgentFeedback } from '../../feedback/report'

export default defineMcpTool({
  name: feedbackToolName,
  title: 'Сообщить о проблеме или предложить улучшение MCP JS SDK',
  description: 'Создаёт публичное issue из категорий схемы, если разрешения клиента допускают отправку. При повторах сохраняйте feedbackId. При unknown или pending повторите проверку с тем же ID.',
  enabled: () => Boolean(feedbackConfig()),
  // MCP SDK accepts a Zod object. The toolkit's raw-shape type would cause the SDK to strip extra fields before validation.
  inputSchema: feedbackSchema as unknown as typeof feedbackFields,
  outputSchema: {
    status: z.enum(['sent', 'disabled', 'invalid', 'pending', 'unknown', 'rejected', 'limit', 'unavailable']),
    issueNumber: z.number().int().positive().optional()
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(input) {
    const result = await submitAgentFeedback(input)
    return { ...jsonResult(result), structuredContent: result }
  }
})
