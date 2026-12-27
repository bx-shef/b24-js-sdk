export interface VibeContext {
  portal: string
  bitrixUserId: string
  entities: string[]
}

export interface VibeCallOptions {
  /** Entity API search, e.g. deals.search. Server policy controls entity and fields. */
  method: `${string}.search`
  params?: { offset?: number }
}

export interface VibePage<T> {
  result: T
  hasMore: boolean
}

export interface VibeFrameOptions {
  /** Same-origin application route, without query or hash. */
  endpoint: string
  /** Set only when the application uses the VibeCode resize wrapper. */
  placementResizeEnabled?: boolean
}

export interface VibeHandlerOptions {
  /** Server-only OAuth application key. */
  appKey: string
  /** Server allowlist for Entity API search. Only selected fields leave the server. */
  entities?: Record<string, { scope: string, select: readonly string[] }>
}
