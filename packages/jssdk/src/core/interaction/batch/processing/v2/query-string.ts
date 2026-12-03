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
  for (const key of Object.keys(value)) {
    append(parts, key, value[key])
  }
  return parts.join('&')
}

function append(parts: string[], key: string, value: unknown): void {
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
  if (Array.isArray(value)) {
    value.forEach((item, index) => append(parts, `${key}[${index}]`, item))
    return
  }
  if (typeof value === 'object') {
    for (const child of Object.keys(value as object)) {
      append(parts, `${key}[${child}]`, (value as Record<string, unknown>)[child])
    }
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
