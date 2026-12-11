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
export function crmSegment(entityTypeId: number): string | undefined {
  return standardCrmSegments.get(entityTypeId)
}

/** Resolve a standard segment without guessing IDs for dynamic types. */
export function entityTypeId(segment: string): number | undefined {
  for (const [id, name] of standardCrmSegments) {
    if (name === segment) return id
  }
  return undefined
}
