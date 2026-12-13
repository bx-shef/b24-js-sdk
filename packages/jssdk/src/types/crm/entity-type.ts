/**
 * CRM Entity Types
 * @link https://dev.1c-bitrix.ru/rest_help/crm/constants.php
 */
export enum EnumCrmEntityType {
  undefined = 'UNDEFINED',
  lead = 'CRM_LEAD',
  deal = 'CRM_DEAL',
  contact = 'CRM_CONTACT',
  company = 'CRM_COMPANY',
  oldInvoice = 'CRM_INVOICE',
  invoice = 'CRM_SMART_INVOICE',
  quote = 'CRM_QUOTE',
  requisite = 'CRM_REQUISITE',
  order = 'ORDER'
}

export enum EnumCrmEntityTypeId {
  undefined = 0,
  lead = 1,
  deal = 2,
  contact = 3,
  company = 4,
  oldInvoice = 5,
  invoice = 31,
  quote = 7,
  requisite = 8,
  order = 14
}

export enum EnumCrmEntityTypeShort {
  undefined = '?',
  lead = 'L',
  deal = 'D',
  contact = 'C',
  company = 'CO',
  oldInvoice = 'I',
  invoice = 'SI',
  quote = 'Q',
  requisite = 'RQ',
  order = 'O'
}

/**
 * Converts a numeric CRM entity type ID to its corresponding short string code.
 * Returns `EnumCrmEntityTypeShort.undefined` when the ID has no matching entry.
 */
export function getEnumCrmEntityTypeShort(id: EnumCrmEntityTypeId): EnumCrmEntityTypeShort {
  const key = EnumCrmEntityTypeId[id] as keyof typeof EnumCrmEntityTypeShort
  return EnumCrmEntityTypeShort[key] || EnumCrmEntityTypeShort.undefined
}

/** Standard v3 CRM item segments used by the MCP consumer. Other types require portal discovery. */
const standardCrmSegments = new Map<number, string>([
  [EnumCrmEntityTypeId.lead, 'lead'],
  [EnumCrmEntityTypeId.deal, 'deal'],
  [EnumCrmEntityTypeId.contact, 'contact'],
  [EnumCrmEntityTypeId.company, 'company'],
  [EnumCrmEntityTypeId.quote, 'quote'],
  [EnumCrmEntityTypeId.invoice, 'smartinvoice']
])

/** A known segment identifies the entity. Method availability is portal- and role-specific. */
export function crmSegment(entityTypeId: number, smartProcessIds?: ReadonlySet<number>): string | undefined {
  const standard = standardCrmSegments.get(entityTypeId)
  if (standard) return standard
  if (Number.isSafeInteger(entityTypeId) && entityTypeId > 0 && smartProcessIds?.has(entityTypeId)) {
    return `smartprocess${entityTypeId}`
  }
  return undefined
}

/** Resolve a standard segment without guessing IDs for dynamic types. */
export function entityTypeId(segment: string, smartProcessIds?: ReadonlySet<number>): number | undefined {
  for (const [id, name] of standardCrmSegments) {
    if (name === segment) return id
  }
  if (smartProcessIds && /^smartprocess[1-9]\d*$/.test(segment)) {
    const id = Number(segment.slice('smartprocess'.length))
    if (crmSegment(id, smartProcessIds) === segment) return id
  }
  return undefined
}

/**
 * Plan a read against the current user's OpenAPI paths. A published method
 * is not a permission check. Never use this as a retry policy after an error.
 * Unknown types and missing aggregates have no implicit v2 equivalent.
 */
export function crmReadVersion(
  entity: number | 'activity' | 'address' | 'requisite',
  operation: 'list' | 'get' | 'aggregate',
  paths: Readonly<Record<string, unknown>>,
  smartProcessIds?: ReadonlySet<number>
): 'v2' | 'v3' | undefined {
  if (operation !== 'list' && operation !== 'get' && operation !== 'aggregate') return undefined
  if (typeof entity !== 'number' && entity !== 'activity' && entity !== 'address' && entity !== 'requisite') return undefined
  const segment = typeof entity === 'number' ? crmSegment(entity, smartProcessIds) : entity
  if (!segment || (typeof entity === 'string' && operation !== 'list')) return undefined
  const path = `/crm.${segment}.${operation}`
  const entry = Object.hasOwn(paths, path) ? paths[path] : undefined
  if (entry && typeof entry === 'object' && Object.hasOwn(entry, 'post')) {
    const post = (entry as Record<string, unknown>)['post']
    if (post && typeof post === 'object' && !Array.isArray(post)) return 'v3'
  }
  return operation === 'aggregate' ? undefined : 'v2'
}
