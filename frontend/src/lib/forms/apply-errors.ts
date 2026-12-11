import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { ErrorCode, isApiError } from '@/lib/api/errors'

/**
 * Puts the backend's field errors (400 INVALID_INPUT) on the form's fields. `rename` maps
 * a backend field to the form's, where they differ (newPassword → password). Returns the
 * ones the form has no field for, so FormAlert can still show them.
 */
export function applyFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
  rename: Record<string, Path<T>> = {},
): Record<string, string> {
  if (!isApiError(error, ErrorCode.INVALID_INPUT)) return {}
  const unknown: Record<string, string> = {}
  for (const [backendField, message] of Object.entries(error.fieldErrors)) {
    const field = rename[backendField] ?? backendField
    if ((fields as readonly string[]).includes(field)) setError(field as Path<T>, { type: 'server', message })
    else unknown[backendField] = message
  }
  return unknown
}
