import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { API, addUser, db, logInBrowser, problem, server } from '@/test/backend'
import { api, onLoggedOut, refresh, setAccessToken } from './client'
import { ApiError, ErrorCode, describeError } from './errors'

describe('refresh', () => {
  it('runs one request for callers that ask at the same time', async () => {
    addUser()
    logInBrowser()
    const tokens = await Promise.all([refresh(), refresh(), refresh()])
    expect(db.calls.refresh).toBe(1)
    expect(new Set(tokens).size).toBe(1)
    expect(tokens[0]).toMatch(/^access-/)
  })

  it('answers null without a session (400 MISSING_COOKIE)', async () => {
    expect(await refresh()).toBeNull()
  })

  it('answers null when the network fails', async () => {
    server.use(http.post(`${API}/api/v1/auth/refresh`, () => HttpResponse.error()))
    expect(await refresh()).toBeNull()
  })
})

describe('api', () => {
  let unsubscribe = () => {}
  afterEach(() => unsubscribe())

  it('refreshes an expired access token once and repeats the request', async () => {
    addUser()
    logInBrowser()
    setAccessToken('expired')
    const me = await api<{ email: string }>('/api/v1/users/me')
    expect(me.email).toBe('jane@example.com')
    expect(db.calls.refresh).toBe(1)
  })

  it('reports the logout and throws when refreshing does not help', async () => {
    const loggedOut = vi.fn<() => void>()
    unsubscribe = onLoggedOut(loggedOut)
    setAccessToken('expired')
    await expect(api('/api/v1/users/me')).rejects.toMatchObject({ status: 401 })
    expect(loggedOut).toHaveBeenCalledOnce()
  })

  it('does not refresh on a 401 from /auth, which is the answer itself', async () => {
    const loggedOut = vi.fn<() => void>()
    unsubscribe = onLoggedOut(loggedOut)
    await expect(
      api('/api/v1/auth/login', { method: 'POST', body: { email: 'x@example.com', password: 'nope' } }),
    ).rejects.toMatchObject({ code: ErrorCode.INVALID_CREDENTIALS })
    expect(db.calls.refresh).toBe(0)
    expect(loggedOut).not.toHaveBeenCalled()
  })

  it('reads code, field errors, Retry-After and traceId from a ProblemDetail', async () => {
    server.use(
      http.get(`${API}/invalid`, () =>
        problem(400, 'INVALID_INPUT', { errors: { email: 'must be a well-formed email' } }),
      ),
      http.get(`${API}/limited`, () => problem(429, 'TOO_MANY_REQUESTS', {}, { 'Retry-After': '40' })),
      http.get(`${API}/broken`, () => problem(500, 'INTERNAL_ERROR', { traceId: 'abc123' })),
    )
    const invalid = await api('/invalid').catch((e: unknown) => e)
    expect(invalid).toMatchObject({ code: 'INVALID_INPUT', fieldErrors: { email: 'must be a well-formed email' } })

    const limited = await api('/limited').catch((e: unknown) => e)
    expect(limited).toMatchObject({ code: 'TOO_MANY_REQUESTS', retryAfter: 40 })
    expect(describeError(limited)).toBe('Too many attempts. Try again in 40 seconds.')

    expect(await api('/broken').catch((e: unknown) => e)).toMatchObject({ traceId: 'abc123' })
  })

  it('turns an answer that is not JSON, e.g. a CORS refusal, into UNKNOWN', async () => {
    server.use(http.get(`${API}/cors`, () => new HttpResponse('Invalid CORS request', { status: 403 })))
    const error = await api('/cors').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 403, code: ErrorCode.UNKNOWN })
  })

  it('turns a failed fetch into NETWORK_ERROR', async () => {
    server.use(http.get(`${API}/down`, () => HttpResponse.error()))
    const error = await api('/down').catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 0, code: ErrorCode.NETWORK_ERROR })
  })
})
