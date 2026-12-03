/**
 * Строка запроса команды batch v2 в форме PHP (`a[b][0]=1`), как `qs.stringify()` с настройками по умолчанию (#198):
 * вложенные объекты и массивы — скобками с индексами, ключи и значения кодируются по RFC 3986, `null` — пустое
 * значение, `undefined` и функции пропускаются, пустые массивы и объекты не дают ничего, дата — ISO-строкой.
 * Своя функция вместо зависимости `qs-esm`: совпадение с ней проверяет тест на тех же входах.
 *
 * @internal
 */
export function stringifyQuery(value: Record<string, unknown>): string {
  const parts: string[] = []
  const ancestors = new WeakSet<object>([value])
  for (const key of Object.keys(value)) {
    append(parts, key, value[key], ancestors)
  }
  return parts.join('&')
}

function append(parts: string[], key: string, value: unknown, ancestors: WeakSet<object>): void {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    return
  }
  if (value === null) {
    parts.push(`${encode(key)}=`)
    return
  }
  if (value instanceof Date) {
    parts.push(`${encode(key)}=${encode(value.toISOString())}`)
    return
  }
  // Buffer Node.js — строкой, как у qs
  if (typeof value === 'object' && (value.constructor as { isBuffer?: (v: unknown) => boolean } | undefined)?.isBuffer?.(value)) {
    parts.push(`${encode(key)}=${encode(String(value))}`)
    return
  }
  if (typeof value === 'object') {
    // Циклическая ссылка — понятная ошибка, как у qs, а не переполнение стека с ростом памяти
    if (ancestors.has(value)) {
      throw new TypeError('Cyclic object value')
    }
    ancestors.add(value)
    if (Array.isArray(value)) {
      value.forEach((item, index) => append(parts, `${key}[${index}]`, item, ancestors))
    } else {
      for (const child of Object.keys(value)) {
        append(parts, `${key}[${child}]`, (value as Record<string, unknown>)[child], ancestors)
      }
    }
    ancestors.delete(value)
    return
  }
  parts.push(`${encode(key)}=${encode(String(value))}`)
}

/**
 * Процентное кодирование RFC 3986: без кодирования только `A–Z a–z 0–9 - . _ ~`. Одиночная половина суррогатной пары
 * заменяется на U+FFFD: `encodeURIComponent` на ней бросает исключение, а qs склеивал её со следующим символом в мусор.
 */
function encode(text: string): string {
  return encodeURIComponent(text.replace(LONE_SURROGATE, '\uFFFD')).replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
