/**
 * The first cursor value of a v2 keyset walk (`callList.make`, `fetchList.make`).
 *
 * The walk pages with `filter['>' + cursorIdKey]`, the same key a caller may
 * already use to narrow the result (`filter: { '>ID': 1000 }`). Starting the
 * cursor at 0 overwrote that condition silently, so the walk returned rows the
 * caller had filtered out — found by the live skills test on a real portal.
 * The caller's lower bound is therefore the starting cursor; anything that is
 * not a finite number above 0 starts from 0 as before.
 */
export function initialCursor(filter: Record<string, unknown> | undefined, moreIdKey: string): number {
  const raw = filter?.[moreIdKey]
  const value = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : Number.NaN)
  return Number.isFinite(value) && value > 0 ? value : 0
}
