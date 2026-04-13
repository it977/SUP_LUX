export function getFriendlySupabaseError(
  error: unknown,
  fallbackMessage = 'Database unavailable. Please retry when Supabase is ready.',
) {
  if (error instanceof Error) {
    const normalizedMessage = error.message.toLowerCase()

    // Only use the generic fallback for genuine network/connectivity failures
    if (
      normalizedMessage.includes('failed to fetch')
      || normalizedMessage.includes('networkerror')
      || normalizedMessage.includes('502')
      || normalizedMessage.includes('bad gateway')
    ) {
      return fallbackMessage
    }

    // For all other errors (including PostgREST 406/PGRST116), show the real message
    return error.message
  }

  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message)
  }

  return fallbackMessage
}