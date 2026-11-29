/**
 * TelegramFormatter: экранирование под parse_mode Markdown и MarkdownV2 (#127).
 *
 * Раньше в Markdown-режимах текст журнала уходил как есть: `_`, `*`, `.` и подобные ломали разметку, и Telegram
 * отвергал запись целиком. HTML-режим проверяет `test/integration/core/codeql-fixes.unit.spec.ts`.
 *
 * Portal-free (`jsSdk:unit`).
 */
import { describe, it, expect } from 'vitest'
import { TelegramFormatter } from '../../../packages/jssdk/src/logger/formatter/telegram-formatter'
import { TelegramHandler } from '../../../packages/jssdk/src/logger/handler/telegram-handler'
import { LogLevel } from '../../../packages/jssdk/src/types/logger'

const record = (message: string, extra: Record<string, unknown> = {}, channel = 'b24') => ({
  channel,
  level: LogLevel.ERROR,
  levelName: 'ERROR',
  message,
  context: {},
  extra,
  timestamp: new Date(2026, 10, 28, 12, 0, 0)
}) as any

const v2 = () => new TelegramFormatter().setParseMode('MarkdownV2')
const legacy = () => new TelegramFormatter(false)

describe('MarkdownV2', () => {
  it('зарезервированные символы в тексте экранируются', () => {
    const text = v2().format(record('a_b*c.d!e(f)[g]h-i+j=k|l{m}n#o>p~q\\r'))
    expect(text).toContain('a\\_b\\*c\\.d\\!e\\(f\\)\\[g\\]h\\-i\\+j\\=k\\|l\\{m\\}n\\#o\\>p\\~q\\\\r')
  })

  it('в code и блоке JSON экранируются только ` и \\', () => {
    const text = v2().format(record('m', { path: 'a`b\\c.d' }, 'ch`1.x'))
    expect(text).toContain('`ch\\`1.x`')
    expect(text).toContain('"a\\`b\\\\\\\\c.d"')
    expect(text).toMatch(/```json\n[\s\S]*\n```$/)
  })

  it('дата внутри code не экранируется как текст', () => {
    expect(v2().format(record('m'))).toContain('_Time:_ `2026-11-28 12:00:00`')
  })
})

describe('Markdown (устаревший)', () => {
  it('_ * ` [ в тексте экранируются, прочее как есть', () => {
    const text = legacy().format(record('a_b*c`d[e]f.g!'))
    expect(text).toContain('a\\_b\\*c\\`d\\[e]f.g!')
  })

  it('«\\» не удваивается: экранирует она только _ * ` [', () => {
    expect(legacy().format(record('C:\\dir a\\_b'))).toContain('C:\\dir a\\\\_b')
  })

  it('обратная кавычка в code и блоке JSON заменяется на \', экранировать её там нельзя', () => {
    const text = legacy().format(record('m', { q: 'x`y' }, 'c`h'))
    expect(text).toContain('`c\'h`')
    expect(text).toContain('"x\'y"')
    expect((text.match(/```/g) ?? []).length).toBe(2)
  })
})

describe('обрезка в Markdown-режимах', () => {
  it('MarkdownV2: многоточие экранировано, «\\» в конце не висит', () => {
    for (let max = 60; max < 90; max++) {
      const text = new TelegramFormatter(true, 'YYYY', max).setParseMode('MarkdownV2').format(record('.'.repeat(200)))
      expect(text.endsWith('\\.\\.\\.')).toBe(true)
      const body = text.slice(0, -6)
      expect(/\\+$/.exec(body)?.[0].length ?? 0, `max=${max}`).toSatisfy((n: number) => n % 2 === 0)
      expect(text.length).toBeLessThanOrEqual(max)
    }
  })

  it('разрез внутри блока JSON закрывает блок', () => {
    for (const formatter of [v2, legacy]) {
      const f = formatter().setMaxMessageLength(120)
      const text = f.format(record('m', { long: 'x'.repeat(300) }))
      expect((text.match(/```/g) ?? []).length % 2).toBe(0)
      expect(text.length).toBeLessThanOrEqual(120)
    }
  })
})

describe('обрезка на заборе блока JSON', () => {
  it('ни при какой длине не остаётся обрывка «`» / «``» и незакрытого блока', () => {
    for (const formatter of [v2, legacy]) {
      const full = formatter().format(record('m', { a: 1 }))
      const start = full.indexOf('```')
      for (let max = start - 2; max < start + 12; max++) {
        const text = formatter().setMaxMessageLength(max).format(record('m', { a: 1 }))
        const body = text.replace(/(\\\.){3}$|\.\.\.$/, '')
        expect(body, `max=${max}`).not.toMatch(/(^|[^`])`{1,2}$/)
        expect((body.match(/```/g) ?? []).length % 2, `max=${max}`).toBe(0)
      }
    }
  })
})

describe('TelegramHandler', () => {
  const handler = (parseMode: 'HTML' | 'Markdown' | 'MarkdownV2') => new TelegramHandler(LogLevel.DEBUG, { botToken: 't', chatId: 1, parseMode, warnInBrowser: false })

  it('форматтер по умолчанию пишет под заданный parse_mode', () => {
    expect(handler('MarkdownV2').getFormatter()!.format(record('a.b'))).toContain('a\\.b')
    expect(handler('HTML').getFormatter()!.format(record('a<b'))).toContain('a&lt;b')
  })

  it('updateSettings({ parseMode }) переключает и форматтер', () => {
    const h = handler('HTML').updateSettings({ parseMode: 'MarkdownV2' })
    const text = h.getFormatter()!.format(record('a.b<c'))
    expect(text).toContain('a\\.b<c')
    expect(text).not.toContain('<b>')
  })
})
