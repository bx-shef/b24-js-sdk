import { feedbackSuffix } from '../../feedback/notice'
import { z } from 'zod'
import { queryCollectionSearchSections } from '@nuxt/content/server'
import { rankSections } from '../../utils/searchDocs'

export default defineMcpPrompt({
  title: 'Подобрать метод SDK под задачу',
  description: 'Подобрать подходящий метод JS SDK Битрикс24 или REST API для конкретной задачи',
  inputSchema: {
    usecase: z.string().max(200).describe('Что нужно сделать в Битрикс24 (например: «создать сделку», «получить список сотрудников», «загрузить файл на Диск»)')
  },
  async handler({ usecase }) {
    const event = useEvent()
    const config = useRuntimeConfig()

    // Не весь список страниц, а лучшие разделы по задаче (#134, A3): агенту не нужно читать оглавление целиком
    const sections = await queryCollectionSearchSections(event, 'docs', { extraFields: ['restApiVersion'] })
    const hits = rankSections(sections as any, usecase, 8).map(hit => ({
      ...hit,
      url: `${config.public.canonicalUrl}${config.public.baseUrl}${hit.path}`
    }))

    return {
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Подбери лучший метод JS SDK Битрикс24 или метод REST API для задачи: «${usecase}». Ответь по-русски, со ссылкой на страницу документации. Лучшие разделы документации по задаче (полный текст страницы — инструмент b24-jssdk-get-documentation-page, другой запрос — b24-jssdk-search-documentation): ${JSON.stringify(hits, null, 2)}` + feedbackSuffix()
          }
        }
      ]
    }
  }
})
