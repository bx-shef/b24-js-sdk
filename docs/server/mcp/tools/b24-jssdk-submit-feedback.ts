import { feedbackConfig, feedbackFields, feedbackToolName, submitAgentFeedback } from '../../utils/agentFeedback'

export default defineMcpTool({
  name: feedbackToolName,
  title: 'Отправить обезличенный отзыв о JS SDK',
  description: 'Создаёт публичный GitHub issue только по явной просьбе пользователя. Передавайте только значения из схемы. Сохраняйте reportId до отправки и повторяйте тот же ID. При unknown или pending не создавайте другой ID для того же отзыва.',
  enabled: () => Boolean(feedbackConfig()),
  inputSchema: feedbackFields,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  handler: input => submitAgentFeedback(input)
})
