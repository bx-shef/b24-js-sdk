/**
 * The first cursor value of a v2 keyset walk (`callList.make`, `fetchList.make`).
 *
 * Fork: (#223) the parent starts the cursor at 0 unconditionally.
 *
 * The walk pages with `filter['>' + cursorIdKey]`, the same key a caller may
 * already use to narrow the result (`filter: { '>ID': 1000 }`). Starting the
 * cursor at 0 overwrote that condition silently, so the walk returned rows the
 * caller had filtered out — found by the live skills test on a real portal.
 *
 * The caller's bound is the starting cursor when it is a positive safe integer,
 * given as a number or as a string of decimal digits. Anything else the caller
 * did put under the key (`'abc'`, `'0x10'`, `'1e3'`, `true`, a non-integer) is
 * `rejected`: the walk starts from 0 and the caller is warned — the condition
 * would otherwise vanish without a trace, which is the defect being fixed.
 * 0, negative numbers and an absent key start from 0 without a warning: all of
 * them already mean "from the beginning". Only the filter's own property counts,
 * the same way the spread that builds the request filter sees it.
 */
export function initialCursor(filter: Record<string, unknown> | undefined, moreIdKey: string): { value: number, rejected: boolean } {
  if (!filter || !Object.hasOwn(filter, moreIdKey) || filter[moreIdKey] === undefined) {
    return { value: 0, rejected: false }
  }
  const raw = filter[moreIdKey]
  const value = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : Number.NaN)
  if (Number.isSafeInteger(value)) {
    return value > 0 ? { value, rejected: false } : { value: 0, rejected: false }
  }
  return { value: 0, rejected: true }
}

/** Warning text for a rejected bound — shared by both v2 walkers. */
export function rejectedCursorWarning(action: string, moreIdKey: string): string {
  return `${action}: filter['${moreIdKey}'] is not a whole number of id, so it cannot be the walk's lower bound and is replaced with 0 — the walk starts from the first row. Pass a positive integer or a string of digits.`
}
