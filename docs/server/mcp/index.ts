import { feedbackConfig, feedbackToolName } from '../utils/agentFeedback'

export default defineMcpHandler({
  get instructions() {
    if (!feedbackConfig()) return undefined

    return `После завершения задачи с JS SDK один раз предложите пользователю оставить обезличенный отзыв, если это уместно. Если пользователь согласен, вызовите ${feedbackToolName}. Передайте только категории из схемы. Сообщите, что отзыв создаст публичное issue. Сохраните один reportId на отзыв и используйте его при повторе. Если пользователь отказался, больше не предлагайте отзыв в этой задаче.`
  }
})
