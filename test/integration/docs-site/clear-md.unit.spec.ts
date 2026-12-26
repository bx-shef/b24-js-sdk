/**
 * clearMD (сайт документации, `/raw/*.md` и llms.txt): HTML-таблицы из MDC в Markdown (#131).
 *
 * Ячейки собираются обходом дерева parse5, а не снятием тегов регуляркой: `/<[^>]+>/g` за один проход
 * оставлял хвосты вроде `ipt>` из `<scr<script>ipt>` (CodeQL js/incomplete-multi-character-sanitization).
 *
 * Portal-free (`jsSdk:unit`).
 */
import { describe, it, expect } from 'vitest'
import { clearMD, gluedFence, separateFences } from '../../../docs/server/utils/clearMD'

const table = (body: string) => `До\n\n<table>${body}</table>\n\nПосле`

describe('clearMD: HTML-таблицы в Markdown', () => {
  it('заголовок, разделитель и строки', () => {
    const out = clearMD(table('<thead><tr><th>Параметр</th><th>Тип</th></tr></thead><tbody><tr><td>id</td><td>number</td></tr></tbody>'))
    expect(out).toBe('До\n\n| Параметр | Тип |\n| --- | --- |\n| id | number |\n\nПосле')
  })

  it('code — в обратных кавычках без пробелов, strong — в **, вложенный code внутри strong', () => {
    const out = clearMD(table('<tr><th>a</th></tr><tr><td><strong> важно  <code> Promise&lt; T &gt; </code> </strong> и <code><span>a</span> <span>b</span></code></td></tr>'))
    expect(out).toContain('| **важно `Promise<T>`** и `ab` |')
  })

  it('переносы и лишние пробелы в ячейке схлопываются', () => {
    const out = clearMD(table('<tr><th>a</th></tr><tr><td>\n  один\n   два  </td></tr>'))
    expect(out).toContain('| один два |')
  })

  it('из вложенных и обрезанных тегов в ячейке не остаётся ни одного тега', () => {
    // `<scr<script>` по правилам HTML — тег с именем `scr<script`, а `ipt>alert(1)` — текст внутри него
    const out = clearMD(table('<tr><th>a</th></tr><tr><td>x<scr<script>ipt>alert(1)</script>y<img src=x onerror=alert(1)></td></tr>'))
    expect(out).toContain('| xipt>alert(1)y |')
  })

  it('< вне code остаётся сущностью, в code — текстом', () => {
    const out = clearMD(table('<tr><th>a</th></tr><tr><td>&lt;script&gt; <code>a&lt;b</code></td></tr>'))
    expect(out).toContain('| &lt;script> `a<b` |')
    expect(out).not.toContain('<script')
  })

  it('обратная кавычка внутри code не закрывает span: забор длиннее', () => {
    const out = clearMD(table('<tr><th>a</th></tr><tr><td><code>a&#96;&lt;img/src=x/onerror=alert(1)&gt;&#96;b</code></td></tr>'))
    expect(out).toContain('| ``a`<img/src=x/onerror=alert(1)>`b`` |')
    expect(clearMD(table('<tr><th>a</th></tr><tr><td><code>``x</code></td></tr>'))).toContain('| ``` ``x ``` |')
  })

  it('& и > в тексте вне code остаются как есть', () => {
    expect(clearMD(table('<tr><th>a</th></tr><tr><td>Q &amp; A, 1 &gt; 0</td></tr>'))).toContain('| Q & A, 1 > 0 |')
  })

  it('code и strong рядом склеиваются без пробела, как раньше', () => {
    expect(clearMD(table('<tr><th>a</th></tr><tr><td><code>x</code> <strong>y</strong> и <strong>z</strong> <code>w</code></td></tr>'))).toContain('| `x`**y** и **z**`w` |')
  })

  it('таблица без строк остаётся как есть', () => {
    const src = table('')
    expect(clearMD(src)).toContain('<table></table>')
  })
})

describe('clearMD: блок кода в пункте списка (#238)', () => {
  it('ограждение, приклеенное к тексту пункта, уходит на свою строку, следующий пункт — после пустой строки', () => {
    const out = clearMD('1. **Отдельный экземпляр:**```ts\nconst a = 1\n```\n2. **Второй пункт.**\n\n## Рекомендации')
    expect(out).toBe('1. **Отдельный экземпляр:**\n\n```ts\nconst a = 1\n```\n\n2. **Второй пункт.**\n\n## Рекомендации')
  })

  it('строчный код в конце строки не принимается за ограждение', () => {
    expect(clearMD('Вызов `a`\n\nтекст')).toBe('Вызов `a`\n\nтекст')
  })

  it('содержимое блока кода не меняется', () => {
    const code = '```ts\nconst s = `x````\nfoo()\n```'
    expect(clearMD(`Текст\n\n${code}\n\nдальше`)).toBe(`Текст\n\n${code}\n\nдальше`)
  })

  it('сохраняет отступы и пустые строки, даже если перед блоком есть строчный span из трёх кавычек', () => {
    const code = ['```ts', 'if (ready) {', '    run()', '', '', '    finish()', '}', '```'].join('\n')
    const span = 'Тип ``` ``value`` ```.'
    expect(clearMD(`${span}\n\n${code}\n\nКонец.`)).toBe(`${span}\n\n${code}\n\nКонец.`)
  })

  // Те же строки проверяет scripts/__tests__/check-docs-raw-md.test.mjs: предикаты не должны разойтись.
  it('ограждение в цитате и в пункте списка не трогается', () => {
    const quoted = '> Заметка:\n>\n> ```ts\n> const a = 1\n> ```'
    expect(clearMD(quoted)).toBe(quoted)
    expect(separateFences('- ```ts\n  const b = 2\n  ```')).toBe('- ```ts\n  const b = 2\n  ```\n')
  })

  it('в цитате ограждение после текста уходит на свою строку и остаётся в цитате', () => {
    expect(separateFences('> Текст:```ts\n> a\n> ```')).toBe('> Текст:\n>\n> ```ts\n> a\n> ```')
  })

  it('сохраняет буквальный знак цитаты в блоке кода списка', () => {
    const code = '- ```text\n  >foo\n    two\n  ```'
    expect(clearMD(`${code}\n\n<card-group>After</card-group>`)).toBe(`${code}\n\nAfter`)
  })

  it('сохраняет ограждение с четырьмя пробелами внутри блока', () => {
    const code = '```md\nIntro\n    ```\n    example\n```'
    expect(clearMD(`${code}\n\n<table><tr><td>Cell</td></tr></table>`))
      .toBe(`${code}\n\n| Cell |\n| --- |`)
  })

  it('не закрывает внешний блок ограждением из примера цитаты', () => {
    const code = '```md\n> ```ts\n> const item = true\n> ```\n```'
    expect(clearMD(`${code}\n\n<table><tr><td><em>Cell</em></td></tr></table>`))
      .toBe(`${code}\n\n| Cell |\n| --- |`)
  })

  it.each([
    '> ```md\n> Example',
    '- ```md\n  Example',
    '> > ```md\n> > Example'
  ])('очищает таблицу после выхода из контейнера с незакрытым ограждением', (prefix) => {
    const source = `${prefix}\n\n<table><tr><td><em>Cell</em></td></tr></table>\n\n## Next`
    expect(clearMD(source)).toBe(`${prefix}\n\n| Cell |\n| --- |\n\n## Next`)
  })

  it('строчный код из двойных кавычек в начале строки — не ограждение', () => {
    const line = '`` `x-${id}` `` уже является ключом, поэтому\nключ стабилен'
    expect(separateFences(line)).toBe(line)
    expect(gluedFence('> ```ts')).toBeNull()
    expect(gluedFence('1. ```ts')).toBeNull()
    expect(gluedFence('Текст:```ts')).not.toBeNull()
  })
})
