/**
 * @see docs/server/utils/transformMDC.ts
 * @see docs/server/plugins/llms.ts
 * @see docs/server/routes/raw/[...slug].md.get.ts
 */
import { parseFragment } from 'parse5'
import type { DefaultTreeAdapterMap } from 'parse5'

function fixBr(content: string): string {
  return content
    .replaceAll('%br%', '\n')
    .replaceAll('%br>%', '\n> ')
}

function cleanSpacesPreserveCode(text: string): string {
  const codeBlocks: string[] = []
  let blockIndex = 0

  const textWithoutCode = text.replace(/```[\s\S]*?```/g, (match) => {
    codeBlocks.push(match)
    return `__CODE_BLOCK_${blockIndex++}__`
  })

  const cleanedText = textWithoutCode.replace(/ {2,}/g, ' ')

  return cleanedText.replace(/__CODE_BLOCK_(\d+)__/g, (_, index) => {
    return codeBlocks[Number.parseInt(index)] || ''
  })
}

function clearTags(content: string): string {
  return content
    .replace(/<card-group[^>]*>/g, '').replace(/<\/card-group>/g, '')
    .replace(/<accordion[^>]*>/g, '').replace(/<\/accordion>/g, '')
    .replace(/<steps[^>]*>/g, '').replace(/<\/steps>/g, '')
    .replace(/<code-group[^>]*>/g, '').replace(/<\/code-group>/g, '')
    .replace(/<collapsible[^>]*>/g, '').replace(/<\/collapsible>/g, '')
    .replace(/<field-group[^>]*>/g, '').replace(/<\/field-group>/g, '')

    .replace(/:{2,}card-group[^}]*\}/g, '')
    .replace(/:{2,}accordion/g, '')
    .replace(/:{2,}steps[^}]*\}/g, '')
    .replace(/:{2,}code-group[^}]*\}/g, '')
    .replace(/:{2,}collapsible/g, '')
    .replace(/:{2,}field-group/g, '')

    .replace(/:{2,}\n/g, '')
}

function clearNewLine(content: string): string {
  return content
    .replace(/> \n/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\| -{4,} /g, '| --- ')
}

function clearLangTsType(content: string): string {
  return content.replace(/\{[^}]*?lang="ts-type"[^}]*\}/g, '').trim()
}

// Таблицы приходят из MDC как HTML. Разбираем их парсером (parse5), а не регулярками: снятие тегов `/<[^>]+>/g`
// неполное (CodeQL js/incomplete-multi-character-sanitization, #131) — `<scr<script>ipt>` переживает один проход.
// На входе только наши страницы, но текст ячейки теперь собирается из узлов дерева, тегам в нём взяться неоткуда.
type HtmlNode = DefaultTreeAdapterMap['node']

function isElement(node: HtmlNode, ...names: string[]): node is DefaultTreeAdapterMap['element'] {
  return 'tagName' in node && names.includes(node.tagName)
}

function childrenOf(node: HtmlNode): HtmlNode[] {
  return 'childNodes' in node ? node.childNodes : []
}

function textOf(node: HtmlNode): string {
  if (node.nodeName === '#text') {
    return (node as DefaultTreeAdapterMap['textNode']).value
  }
  return childrenOf(node).map(textOf).join('')
}

// Текст ячейки: `code` — в обратных кавычках без пробелов внутри, `strong` — в `**`, остальное — текст
function cellText(node: HtmlNode): string {
  if (isElement(node, 'code')) {
    return codeSpan(textOf(node).trim().replace(/\s+/g, ''))
  }
  if (isElement(node, 'strong')) {
    return '**' + childrenOf(node).map(cellText).join('').trim().replace(/\s+/g, ' ') + '**'
  }
  if (node.nodeName === '#text') {
    return escapeHtml((node as DefaultTreeAdapterMap['textNode']).value)
  }
  return childrenOf(node).map(cellText).join('')
}

// parse5 раскрывает сущности: `&lt;script&gt;` в тексте ячейки стал бы тегом в выводе. Вне `code` возвращаем `<`
// обратно в `&lt;` — тег начинается только с него; `&` и `>` оставляем, как было при снятии тегов регуляркой.
function escapeHtml(text: string): string {
  return text.replace(/</g, '&lt;')
}

// Code span по CommonMark: забор из обратных кавычек длиннее самой длинной серии внутри, иначе кавычка из
// содержимого (в том числе раскрытая `&#96;`) закрыла бы span и вынесла остаток — с тегом — наружу.
function codeSpan(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(run => run.length))
  const fence = '`'.repeat(longest + 1)
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : ''
  return `${fence}${pad}${text}${pad}${fence}`
}

function findAll(node: HtmlNode, names: string[], out: DefaultTreeAdapterMap['element'][] = []): DefaultTreeAdapterMap['element'][] {
  for (const child of childrenOf(node)) {
    if (isElement(child, ...names)) {
      out.push(child)
    } else {
      findAll(child, names, out)
    }
  }
  return out
}

function convertHtmlTablesToMarkdown(input: string): string {
  return input.replace(/<table>[\s\S]*?<\/table>/g, (tableHtml: string) => {
    const rows = findAll(parseFragment(tableHtml), ['tr'])
    if (rows.length === 0) return tableHtml

    const markdownRows: string[] = []

    rows.forEach((row, i) => {
      const cells = findAll(row, ['th', 'td']).map(cell => normalizeCell(cellText(cell)))

      if (cells.length > 0) {
        markdownRows.push(`| ${cells.join(' | ')} |`)

        if (i === 0) {
          markdownRows.push(`| ${cells.map(() => '---').join(' | ')} |`)
        }
      }
    })

    return markdownRows.join('\n')
  })
}

function normalizeCell(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\*\*\s*`/g, '**`')
    .replace(/`\s*\*\*/g, '`**')
    .trim()
}

// Форк: (#238) блок кода внутри пункта списка `minimark` выводит без перевода строки: «1. **Текст:**```ts» и
// сразу за закрывающим ограждением — «2. …». Открывающее ограждение тогда не распознаётся, и всё до следующего
// ``` (вплоть до заголовка раздела) читается как код. Ставим ограждения на свои строки с пустой строкой
// до и после. Внутри блока кода ничего не трогаем.
// Склеенным считаем ограждение, перед которым стоит ТЕКСТ, а не только префиксы строки: `> ```ts` в цитате и
// `- ```ts` в пункте списка — правильная разметка, её трогать нельзя. Префикс цитаты при разрезе сохраняем.
// По CommonMark строка с обратной кавычкой после ``` — строчный код, а не ограждение.
// Допущение: ограждения — ровно три обратные кавычки (ни 4+, ни `~~~` в документации нет).
const FENCE_PREFIX = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s*)?$/

/** Текст перед ``` в конце строки, если ограждение приклеено к тексту; иначе null. Общая с `scripts/check-docs-raw-md.mjs`. */
export function gluedFence(line: string): { before: string, quote: string, fence: string } | null {
  const glued = /^(.*\S)\s*(```[\w-]*)\s*$/.exec(line)
  if (!glued) return null
  const before = glued[1]!
  if (FENCE_PREFIX.test(before)) return null
  if (/`/.test(before.replace(/`[^`]*`/g, ''))) return null
  const quote = /^(?:\s*>)*/.exec(before)![0]
  return { before, quote, fence: glued[2]! }
}

export function separateFences(content: string): string {
  const out: string[] = []
  const quoteOf = (line: string) => /^(?:\s*>)*/.exec(line)![0]
  const isBlank = (line: string) => line.replace(/^(?:\s*>)*/, '').trim() === ''
  let inCode = false
  let codeQuote = ''
  for (const line of content.split('\n')) {
    if (inCode) {
      out.push(line)
      if (/^\s*(?:>\s*)*```\s*$/.test(line)) {
        inCode = false
        // В цитате пустую строку не ставим: «>» продлил бы цитату на следующий абзац, а «» оборвал бы её.
        if (!codeQuote) out.push('')
      }
      continue
    }
    const glued = gluedFence(line)
    if (glued) {
      out.push(glued.before, glued.quote ? glued.quote.trimEnd() : '', glued.quote ? `${glued.quote} ${glued.fence}` : glued.fence)
      inCode = true
      codeQuote = glued.quote
      continue
    }
    if (/^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?```[^`]*$/.test(line)) {
      codeQuote = quoteOf(line)
      if (out.length > 0 && !isBlank(out[out.length - 1]!)) out.push(codeQuote.trimEnd())
      inCode = true
    }
    out.push(line)
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n')
}

export function clearMD(content: string): string {
  let result = content

  result = fixBr(result)
  result = clearLangTsType(result)
  result = convertHtmlTablesToMarkdown(result)
  result = clearTags(result)
  result = clearNewLine(result)
  result = separateFences(result)
  result = cleanSpacesPreserveCode(result)

  return result
}
