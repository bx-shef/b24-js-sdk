import { z } from 'zod'

export default defineMcpPrompt({
  title: 'Сгенерировать пример кода с SDK',
  description: 'Сгенерировать пример кода с JS SDK Битрикс24 для конкретной задачи',
  inputSchema: {
    usecase: z.string().describe('Задача (например: «обновить 100 сделок пакетным запросом», «загрузка файла с прогрессом»)'),
    // Перечисление, а не строка: `v9` или `ver4` раньше молча уходили в текст промпта (#236)
    restApiVersion: z.enum(['ver2', 'ver3']).optional().describe('Версия REST API: ver2 или ver3 (по умолчанию ver2, как в навыках SDK)')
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
            text: `Напиши полный пример кода с @bxshefby/b24jssdk для задачи: «${usecase}». Используй REST API ${version}. В примере — импорты, инициализация, основная логика, обработка ошибок; комментарии к ключевым шагам в коде — на английском, пояснения к примеру — по-русски.`
          }
        }
      ]
    }
  }
})
