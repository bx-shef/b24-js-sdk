import { tool } from 'ai'
import { z } from 'zod'
import { DEV_REQUEST_KINDS, DEV_REQUEST_SUMMARY_MAX } from '../../shared/devRequest'

export const devRequestInputSchema = z.object({
  summary: z.string().trim().min(1).max(DEV_REQUEST_SUMMARY_MAX).describe('Черновик заявки: что нужно и зачем, пример кода или шаги воспроизведения, до 1500 знаков. Без личных данных пользователя.'),
  kind: z.enum(DEV_REQUEST_KINDS).describe('feature — интеграция, приложение или доработка, bug — ошибка в SDK, question — вопрос без ответа в документации.')
})

/** Результат инструмента: только черновик и вид. Адреса нет — окно берёт его из константы. */
export function devRequestResult(input: z.infer<typeof devRequestInputSchema>) {
  return { summary: input.summary, kind: input.kind }
}

/**
 * Инструмент «заявка на разработку». Ничего не отправляет: окно показывает карточку с текстом заявки и кнопкой
 * «Открыть форму», отправляет заявку сам пользователь.
 */
export const requestDevelopmentTool = tool({
  description: 'Предложить пользователю заявку на разработку: нужна интеграция, приложение или доработка, найдена ошибка в SDK или ответа нет в документации. Ничего не отправляет: окно покажет карточку с текстом заявки и кнопкой, которая открывает форму. Вызывай только при реальной потребности, не в каждом ответе.',
  inputSchema: devRequestInputSchema,
  execute: async input => devRequestResult(input)
})
