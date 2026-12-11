import { CircleAlertIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ErrorCode, describeError, isApiError } from '@/lib/api/errors'

type FormAlertProps = {
  error: unknown
  /** What to say for codes that mean something on this page; others get describeError. */
  messages?: Partial<Record<string, ReactNode>>
  /** Field errors the form had no field for (from applyFieldErrors). */
  unmatchedFieldErrors?: Record<string, string>
}

/** The error of a whole form. Field errors are shown on their fields instead. */
export function FormAlert({ error, messages, unmatchedFieldErrors }: FormAlertProps) {
  if (!error) return null
  if (isApiError(error, ErrorCode.INVALID_INPUT) && Object.keys(error.fieldErrors).length > 0) {
    const rest = Object.entries(unmatchedFieldErrors ?? {})
    if (rest.length === 0) return null
    return <ErrorBox>{rest.map(([field, message]) => `${field}: ${message}`).join('. ')}</ErrorBox>
  }
  const message = (isApiError(error) && messages?.[error.code]) || describeError(error)
  const traceId = isApiError(error) ? error.traceId : null
  return (
    <ErrorBox>
      {message}
      {traceId && <span className="mt-1 block text-xs opacity-80 tabular-nums">Error ID: {traceId}</span>}
    </ErrorBox>
  )
}

function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}
