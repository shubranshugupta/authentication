import type { Problem } from './types'

/** The codes the app acts on. Decide by code, never by msg or detail, which can change. */
export const ErrorCode = {
  INVALID_INPUT: 'INVALID_INPUT',
  MISSING_COOKIE: 'MISSING_COOKIE',
  INVALID_CODE: 'INVALID_CODE',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TWO_FACTOR_LOGIN_EXPIRED: 'TWO_FACTOR_LOGIN_EXPIRED',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  WRONG_PASSWORD: 'WRONG_PASSWORD',
  ACCESS_DENIED: 'ACCESS_DENIED',
  NOT_FOUND: 'NOT_FOUND',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  ADMIN_ACTION_REFUSED: 'ADMIN_ACTION_REFUSED',
  EMAIL_CHANGE_REFUSED: 'EMAIL_CHANGE_REFUSED',
  SESSION_NOT_FOUND: 'SESSION_NOT_FOUND',
  USER_ALREADY_EXISTS: 'USER_ALREADY_EXISTS',
  TOKEN_ALREADY_EXISTS: 'TOKEN_ALREADY_EXISTS',
  TWO_FACTOR_ALREADY_ENABLED: 'TWO_FACTOR_ALREADY_ENABLED',
  TWO_FACTOR_NOT_SET_UP: 'TWO_FACTOR_NOT_SET_UP',
  TWO_FACTOR_NOT_ENABLED: 'TWO_FACTOR_NOT_ENABLED',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  CAPTCHA_FAILED: 'CAPTCHA_FAILED',
  CAPTCHA_UNAVAILABLE: 'CAPTCHA_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  /** Not from the backend: the request never got an answer. */
  NETWORK_ERROR: 'NETWORK_ERROR',
  /** Not from the backend: an error answer that isn't a ProblemDetail, e.g. a CORS refusal. */
  UNKNOWN: 'UNKNOWN',
} as const

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  /** The longer explanation. Some codes carry the useful sentence here, e.g. EMAIL_CHANGE_REFUSED. */
  readonly detail: string | null
  /** From `errors` on 400 INVALID_INPUT: field name → problem. */
  readonly fieldErrors: Record<string, string>
  /** From the Retry-After header on 429, in seconds. */
  readonly retryAfter: number | null
  /** On 500, so the user can report it. */
  readonly traceId: string | null

  constructor(init: {
    status: number
    code: string
    message: string
    detail?: string | null
    fieldErrors?: Record<string, string>
    retryAfter?: number | null
    traceId?: string | null
  }) {
    super(init.message)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.detail = init.detail ?? null
    this.fieldErrors = init.fieldErrors ?? {}
    this.retryAfter = init.retryAfter ?? null
    this.traceId = init.traceId ?? null
  }

  static async from(res: Response): Promise<ApiError> {
    let problem: Partial<Problem> = {}
    try {
      problem = (await res.json()) as Partial<Problem>
    } catch {
      // Not JSON. A plain 403 is usually CORS: the app's origin is missing from
      // CORS_ALLOWED_ORIGINS on the backend (frontend.md, section 2).
    }
    const retryAfter = Number(res.headers.get('Retry-After'))
    return new ApiError({
      status: res.status,
      code: typeof problem.code === 'string' ? problem.code : ErrorCode.UNKNOWN,
      message: problem.msg ?? problem.detail ?? `Request failed with status ${res.status}`,
      detail: problem.detail,
      fieldErrors: problem.errors,
      retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
      traceId: problem.traceId,
    })
  }

  static network(cause: unknown): ApiError {
    const error = new ApiError({ status: 0, code: ErrorCode.NETWORK_ERROR, message: 'Network error' })
    error.cause = cause
    return error
  }
}

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code)
}

/** "40 seconds", "1 minute", "3 minutes". */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`
  const minutes = Math.ceil(seconds / 60)
  return `${minutes} minute${minutes === 1 ? '' : 's'}`
}

/**
 * A sentence for the errors any request can get. Pages handle the codes that mean
 * something for them first, then fall back to this.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.'
  switch (error.code) {
    case ErrorCode.NETWORK_ERROR:
      return 'Can’t reach the server. Check your connection and try again.'
    case ErrorCode.TOO_MANY_REQUESTS:
      return error.retryAfter
        ? `Too many attempts. Try again in ${formatWait(error.retryAfter)}.`
        : 'Too many attempts. Try again later.'
    case ErrorCode.INTERNAL_ERROR:
      return 'Something went wrong on our side. Please try again.'
    case ErrorCode.UNKNOWN:
      return 'Something went wrong. Please try again.'
    default:
      return error.message
  }
}
