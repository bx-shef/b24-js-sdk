/**
 * Форк: (#238) у строчного кода и ссылок в дереве остаются атрибуты отрисовки — `className`, `language`,
 * `style` (подсветка `{lang="ts-type"}`) и `rel` (`nofollow`). `minimark` выводит их в Markdown как
 * `{className="…"}` и `{rel="[\"nofollow\"]"}` посреди текста — 758 строк на 84 из 99 страниц и в `llms-full.txt`.
 * Агенту они не нужны: у строчного кода снимаем все, у ссылки оставляем только адрес. Код внутри `pre`
 * не трогаем — его язык и текст живут в свойствах `pre`. У прочих элементов снимаем классы, стили и data-атрибуты.
 */
export function stripRenderAttrs(node: unknown, insidePre = false): void {
  if (!Array.isArray(node)) return
  const tag = node[0]
  const props = node[1]
  if (props && typeof props === 'object' && !Array.isArray(props)) {
    if (tag === 'code' && !insidePre) {
      node[1] = {}
    } else if (tag === 'a') {
      const href = (props as { href?: unknown }).href
      node[1] = typeof href === 'string' ? { href } : {}
    } else if (tag !== 'pre' && !insidePre) {
      // Прочие элементы (сноски `<section className="footnotes" dataFootnotes>` и т. п.): классы, стили и
      // data-атрибуты нужны только для отрисовки.
      const kept: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
        if (key === 'className' || key === 'class' || key === 'style' || /^data[A-Z-]/.test(key)) continue
        kept[key] = value
      }
      node[1] = kept
    }
  }
  for (let i = 2; i < node.length; i++) {
    stripRenderAttrs(node[i], insidePre || tag === 'pre')
  }
}
