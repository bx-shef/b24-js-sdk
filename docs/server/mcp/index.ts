import { feedbackInstruction } from '../feedback/notice'

export default defineMcpHandler({
  get instructions() {
    return feedbackInstruction()
  }
})
