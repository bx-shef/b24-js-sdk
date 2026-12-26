import { feedbackConfig } from '../utils/agentFeedback'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return { enabled: Boolean(feedbackConfig()) }
})
