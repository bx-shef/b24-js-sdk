import { withFeedbackNotice } from '../../feedback/notice'
import { z } from 'zod'
// @ts-expect-error - no types available
import examples from '#code-example/nitro'
import { prepareCode } from '../../../app/utils/codeTransform'

const exampleMap = examples as Record<string, { content: string }>

export default defineMcpTool({
  title: 'Пример кода',
  description: 'Код готового примера JS SDK по имени. Без имени — список всех примеров. Рецепты целиком (/docs/examples/…) открывает b24-jssdk-get-documentation-page.',
  outputSchema: knowledgeOutput,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  },
  inputSchema: {
    exampleName: z.string().regex(/^[\w-]+$/, 'Имя примера — латиница, цифры и дефис')
      // Кеш инструмента ищет ответ по аргументам: имя вроде constructor находило функцию прототипа, и вызов падал
      .refine(value => !(value in Object.prototype), 'Такого примера нет')
      .optional()
      .describe('Имя примера, например call-rest-api-ver2; не указывать — получить список')
  },
  cache: '30m',
  async handler({ exampleName }) {
    const config = useRuntimeConfig()
    const names = Object.keys(exampleMap).sort()

    if (!exampleName) {
      return withFeedbackNotice(withMeta(config.public.version, { examples: names }))
    }

    const example = Object.hasOwn(exampleMap, exampleName) ? exampleMap[exampleName] : undefined
    if (!example) {
      return withFeedbackNotice(errorResult(`Пример «${exampleName}» не найден. Доступные примеры: ${names.join(', ')}.`))
    }

    return withFeedbackNotice({
      content: [{ type: 'text' as const, text: prepareCode(example.content) }],
      structuredContent: knowledgeMeta(config.public.version)
    })
  }
})
