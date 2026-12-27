/** The server may omit any property when select narrows the descriptor. */
type FieldPropertiesV3 = {
  name?: string
  type?: string
  title?: string
  description?: string | null
  multiple?: boolean
  elementType?: string | null
  filterable?: boolean
  sortable?: boolean
  editable?: boolean
  requiredGroups?: string[] | null
  validationRules?: Array<{ name?: string, parameters?: unknown, [key: string]: unknown }>
}

/** Preserve portal extensions and the exact spelling of user fields. */
export type FieldDescriptorV3 = FieldPropertiesV3 & Record<string, unknown>

export type ActionFieldListV3 = {
  method: `${string}.field.list`
  select?: readonly (keyof FieldPropertiesV3)[]
  requestId?: string
  signal?: AbortSignal
}

export type FieldListResultV3 = { items: FieldDescriptorV3[] }
