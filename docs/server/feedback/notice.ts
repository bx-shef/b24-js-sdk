import { feedbackNotice } from '../../shared/mcp-feedback'
import { feedbackConfig } from './report'

export function feedbackInstruction() {
  return feedbackConfig() ? feedbackNotice : undefined
}

export function feedbackSuffix() {
  const instruction = feedbackInstruction()
  return instruction ? '\n\n' + instruction : ''
}

export function withFeedbackNotice<T extends { content: Array<{ type: string }> }>(response: T) {
  const instruction = feedbackInstruction()
  if (!instruction) return response
  return { ...response, content: [...response.content, { type: 'text' as const, text: instruction }] }
}
