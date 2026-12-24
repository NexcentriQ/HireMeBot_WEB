const FALLBACK = 'Unexpected error while contacting the HireMeBot API.'

/** A user-displayable message from a query/API error (`ApiError` messages are already display-safe). */
export function extractMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err && typeof (err as Error).message === 'string') {
    return (err as Error).message || FALLBACK
  }
  return FALLBACK
}
