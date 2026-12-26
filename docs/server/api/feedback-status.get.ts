import { feedbackInstruction } from '../feedback/notice'

export default defineEventHandler(() => {
  const instruction = feedbackInstruction()
  return { enabled: Boolean(instruction), instruction }
})
