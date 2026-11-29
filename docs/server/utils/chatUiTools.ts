import { tool } from 'ai'
import { z } from 'zod'
import { UI_COMPONENT_CATEGORIES, UI_COMPONENT_SECTIONS, UI_TOOLS, callUiTool, createUiBudget } from './uiDocs'

/**
 * Инструменты чата к Bitrix24 UI (`@bxshefby/b24ui-nuxt`) и каталогу иконок bx24 — через MCP b24-ui (#134, B1).
 * Только чтение. Собираются заново на каждый запрос чата: у каждого вопроса свой предел обращений.
 */
export function createUiTools(budget = createUiBudget()) {
  return {
    [UI_TOOLS.searchComponents]: tool({
      description: 'Поиск компонентов Bitrix24 UI (b24-ui.bx-shef.by) по имени, категории или задаче: «таблица», «форма», «модальное окно». Любой компонент UI подтверждай этим инструментом и `b24-ui-get-component`, не называй компоненты и props по памяти. Не больше 4 обращений к UI на вопрос. Только чтение.',
      inputSchema: z.object({
        search: z.string().min(1).max(100).optional().describe('Что искать, 1–100 знаков'),
        category: z.enum(UI_COMPONENT_CATEGORIES).optional().describe('Категория компонента')
      }).refine(v => v.search || v.category, 'Нужен search или category'),
      execute: async (input, options) => callUiTool(UI_TOOLS.searchComponents, input, { budget, signal: options?.abortSignal })
    }),
    [UI_TOOLS.getComponent]: tool({
      description: 'Документация компонента Bitrix24 UI: использование, примеры, API (props, slots, events). Имя — `B24Table`, `Table` или `table`. Чтобы ответ был короче, проси нужные разделы `sections`. Только чтение.',
      inputSchema: z.object({
        componentName: z.string().min(2).max(40).regex(/^[a-z][\w-]*$/i).describe('Имя компонента, например B24Table'),
        sections: z.array(z.enum(UI_COMPONENT_SECTIONS)).min(1).max(4).optional().describe('Разделы: usage, examples, api, theme')
      }),
      execute: async (input, options) => callUiTool(UI_TOOLS.getComponent, input, { budget, signal: options?.abortSignal })
    }),
    [UI_TOOLS.searchIcons]: tool({
      description: 'Поиск иконок Битрикс24 (коллекция bx24, каталог b24-icons.bx-shef.by) по-русски или по-английски, а также по старому имени компонента (`CheckLIcon`). Только чтение.',
      inputSchema: z.object({
        query: z.string().min(1).max(100).describe('Запрос: «корзина», «arrow down», «CheckLIcon»'),
        limit: z.number().int().min(1).max(20).optional().describe('Сколько групп иконок, 1–20')
      }),
      execute: async (input, options) => callUiTool(UI_TOOLS.searchIcons, input, { budget, signal: options?.abortSignal })
    })
  }
}
