import { feedbackSuffix } from '../../feedback/notice'
import { z } from 'zod'

export default defineMcpPrompt({
  title: 'Сгенерировать пример кода с SDK',
  description: 'Сгенерировать пример кода с JS SDK Битрикс24 для конкретной задачи',
  inputSchema: {
    usecase: z.string().max(2000).describe('Задача (например: «обновить 100 сделок пакетным запросом», «загрузка файла с прогрессом»)'),
    // Только две версии: иное значение отклоняется проверкой схемы и не попадает в текст промпта (#236).
    // Клиент MCP видит у аргумента промпта лишь описание, поэтому допустимые значения названы и в нём.
    // Пустую строку часть клиентов шлёт вместо незаполненного аргумента — это «по умолчанию». Не `z.preprocess`:
    // с ним SDK MCP перестаёт видеть, что аргумент необязательный.
    restApiVersion: z.union([z.literal(''), z.enum(['ver2', 'ver3'])]).optional().describe('Версия REST API: ver2 или ver3. По умолчанию ver2, как в навыках SDK; ver3 — когда метод есть в REST API v3')
  },
  async handler({ usecase, restApiVersion }) {
    // По умолчанию v2 — так же советуют навыки (skills/README.md); v3 — когда метод есть в v3 (#205)
    const version = restApiVersion || 'ver2'

    return {
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Напиши полный пример кода с @bxshefby/b24jssdk для задачи: «${usecase}». Используй REST API ${version}. В примере — импорты, инициализация, основная логика, обработка ошибок; комментарии к ключевым шагам в коде — на английском, пояснения к примеру — по-русски.` + feedbackSuffix()
          }
        }
      ]
    }
  }
})
