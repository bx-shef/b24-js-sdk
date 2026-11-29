import type { Formatter, LogRecord } from '../../types/logger'
import { AbstractFormatter } from './abstract-formatter'

/**
 * Telegram `parse_mode` the formatter writes for.
 */
export type TelegramParseMode = 'HTML' | 'Markdown' | 'MarkdownV2'

// Обратная кавычка — через \u0060: одиночная «`» в коде ломает проверку справочника API (она вырезает шаблонные строки)
const LEGACY_MARKDOWN_RESERVED = new Set(['_', '*', '\u0060', '['])

/**
 * TelegramFormatter
 *
 * Formats a log entry for sending to Telegram. The channel, the message, the context and the extra data are
 * escaped for the selected `parse_mode`, so characters from a log line are shown as text and do not make
 * Telegram reject the message:
 * - `HTML` (default): `<`, `>`, `&`, quotes;
 * - `MarkdownV2`: every character the mode reserves outside entities, and `` ` `` / `\` inside code;
 * - `Markdown` (legacy): `_`, `*`, `` ` ``, `[` outside entities; inside code a backtick cannot be escaped and is
 *   replaced with `'`.
 *
 * @link https://core.telegram.org/bots/api#formatting-options
 */
export class TelegramFormatter extends AbstractFormatter implements Formatter {
  private parseMode: TelegramParseMode
  private maxMessageLength: number

  constructor(
    useHtml: boolean = true,
    dateFormat: string = 'YYYY-MM-DD HH:mm:ss',
    maxMessageLength: number = 4096
  ) {
    super(dateFormat)
    this.parseMode = useHtml ? 'HTML' : 'Markdown'
    this.maxMessageLength = maxMessageLength
  }

  public override format(record: LogRecord): string {
    // Basic formatting
    let message = this._formatBaseMessage(record)

    // Add context and extra, if any
    const additionalInfo = this._formatAdditionalInfo(record)
    if (additionalInfo) {
      message += `\n\n${additionalInfo}`
    }

    // Truncate the message if it exceeds the maximum length
    if (message.length > this.maxMessageLength) {
      message = this._truncate(message)
    }

    return message
  }

  // Обрезка не должна оставлять разметку, которую Telegram отвергнет целиком (#121, #127): разрезанную
  // HTML-сущность (`&am`), одиночную «\» в конце, незакрытый блок кода
  protected _truncate(message: string): string {
    const ellipsis = this.parseMode === 'MarkdownV2' ? '\\.\\.\\.' : '...'
    // В Markdown — место и под закрытие блока кода (\n```)
    const reserve = this.parseMode === 'HTML' ? 0 : 4
    let cut = message.substring(0, this.maxMessageLength - ellipsis.length - reserve)

    if (this.parseMode === 'HTML') {
      cut = cut.replace(/&[#a-z0-9]{0,7}$/i, '')
      return cut + ellipsis
    }

    // Нечётное число «\» в конце — экранирование, у которого отрезали символ
    const slashes = /\\+$/.exec(cut)?.[0].length ?? 0
    if (slashes % 2 === 1) {
      cut = cut.slice(0, -1)
    }

    // Обрывок забора (одна или две «`» в конце) — не код и не текст, Telegram его отвергнет
    cut = cut.replace(/(?<!`)`{1,2}$/, '')

    // Разрез внутри блока ``` — закрыть его, многоточие уже снаружи
    const fences = cut.match(/```/g)?.length ?? 0
    if (fences % 2 === 1) {
      return `${cut}\n\`\`\`${ellipsis}`
    }
    return cut + ellipsis
  }

  protected _formatBaseMessage(record: LogRecord): string {
    // Всё через String(): запись приходит и без levelName, а раньше значения подставлялись в шаблон как есть
    const date = String(this._formatDate(record.timestamp))
    const level = String(record.levelName)
    const channel = String(record.channel)
    const message = String(record.message)

    if (this.parseMode === 'HTML') {
      // Канал и сообщение экранируются (#121): «<» или «&» в тексте журнала Telegram отвергает
      // (parse_mode HTML) — запись терялась, а теги из сообщения становились разметкой
      return `<b>${this._escapeHtml(level)}</b> | <code>${this._escapeHtml(channel)}</code>\n`
        + `<i>Time:</i> ${this._escapeHtml(date)}\n`
        + `<i>Message:</i>\n${this._escapeHtml(message)}`
    }

    return `*${this._escapeText(level)}* \`${this._escapeCode(channel)}\`\n`
      + `_Time:_ \`${this._escapeCode(date)}\`\n`
      + `_Message:_\n${this._escapeText(message)}`
  }

  protected _formatAdditionalInfo(record: LogRecord): string {
    const parts: string[] = []

    // Add context if it is not empty
    if (record.context && Object.keys(record.context).length > 0) {
      parts.push(this._formatJsonBlock('Context', JSON.stringify(record.context, null, 2)))
    }

    // Add extra if it is not empty
    if (record.extra && Object.keys(record.extra).length > 0) {
      parts.push(this._formatJsonBlock('Extra', JSON.stringify(record.extra, null, 2)))
    }

    return parts.join('\n\n')
  }

  protected _formatJsonBlock(title: string, json: string): string {
    if (this.parseMode === 'HTML') {
      return `<i>${title}:</i>\n<pre><code class="language-json">${this._escapeHtml(json)}</code></pre>`
    }
    return `_${title}:_\n\`\`\`json\n${this._escapeCode(json)}\n\`\`\``
  }

  // Текст вне сущностей в Markdown-режимах
  protected _escapeText(text: string): string {
    if (this.parseMode === 'MarkdownV2') {
      return this._escapeMarkdownV2(text)
    }
    // В устаревшем Markdown «\» экранирует только `_`, `*`, `` ` ``, `[`, а перед другим символом остаётся буквой. Её не
    // удваиваем: Telegram показал бы две косые. `a\_b` уходит как `a\\_b` и читается как «\» и «_»
    return Array.from(text, char => LEGACY_MARKDOWN_RESERVED.has(char) ? `\\${char}` : char).join('')
  }

  // Текст внутри `code` и ```pre```: в MarkdownV2 экранируются только «`» и «\», в старом Markdown экранирования
  // внутри сущности нет — обратная кавычка закрыла бы её, поэтому заменяется на «'»
  protected _escapeCode(text: string): string {
    if (this.parseMode === 'MarkdownV2') {
      return text.replace(/[\\`]/g, '\\$&')
    }
    return text.replace(/`/g, '\'')
  }

  protected _escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')
  }

  protected _escapeMarkdownV2(text: string): string {
    // Все символы, которые MarkdownV2 требует экранировать вне сущностей, включая саму «\» (#121)
    return text.replace(/[\\_*[\]()~`>#+\-=|{}.!]/g, '\\$&')
  }

  /**
   * Set the use of HTML markup
   */
  public setUseHtml(useHtml: boolean): this {
    this.parseMode = useHtml ? 'HTML' : 'Markdown'
    return this
  }

  /**
   * Set the Telegram `parse_mode` to escape for
   */
  public setParseMode(parseMode: TelegramParseMode): this {
    this.parseMode = parseMode
    return this
  }

  /**
   * // Set the maximum message length
   */
  public setMaxMessageLength(maxLength: number): this {
    this.maxMessageLength = maxLength
    return this
  }
}
