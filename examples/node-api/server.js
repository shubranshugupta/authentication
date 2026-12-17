// A small API of your own that accepts AuthCore's access tokens. It checks each token
// itself, with AuthCore's public keys: no secret of AuthCore's, and no call to AuthCore per
// request. See docs/checking-tokens.md.
//
//   AUTHCORE_ISSUER=https://auth.example.com AUTHCORE_AUDIENCE=orders-api node server.js
//
// GET /me     who the token is for (any user)
// GET /admin  only for users with the ADMIN role
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { createRemoteJWKSet, errors, jwtVerify } from 'jose'

/**
 * Checks "Authorization: Bearer <token>": AuthCore's signature, the issuer, the audience
 * and the expiry. Resolves to the token's claims, or null for a missing or refused token.
 */
export function tokenChecker({ issuer, audience }) {
  // The public keys: fetched at the first token, kept, and fetched again when a token
  // names a key that isn't among them (AuthCore got a new one).
  const keys = createRemoteJWKSet(new URL(`${issuer.replace(/\/$/, '')}/.well-known/jwks.json`))

  return async (authorization) => {
    const token = /^Bearer (\S+)$/.exec(authorization ?? '')?.[1]
    if (!token) return null
    try {
      const { payload } = await jwtVerify(token, keys, { issuer, audience, algorithms: ['RS256'] })
      return payload
    } catch (error) {
      // A token that is wrong, tampered with, expired, or for someone else. Anything
      // else, such as AuthCore being unreachable for its keys, isn't the client's fault.
      if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout)) return null
      throw error
    }
  }
}

export function app({ issuer, audience }) {
  const check = tokenChecker({ issuer, audience })
  return createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    let user
    try {
      user = await check(request.headers.authorization)
    } catch (error) {
      console.error('Could not check the token:', error.message)
      return send(503, { error: 'The token could not be checked. Try again later.' })
    }
    if (!user) return send(401, { error: 'A valid AuthCore access token is required.' })

    // The token says who the user is: no need to ask AuthCore.
    if (request.url === '/me')
      return send(200, { id: user.sub, email: user.email, emailVerified: user.email_verified, name: user.name, roles: user.roles })
    if (request.url === '/admin')
      return user.roles?.includes('ADMIN')
        ? send(200, { message: `Hello, admin ${user.name}.` })
        : send(403, { error: 'Admins only.' })
    return send(404, { error: 'Not found.' })
  })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issuer = process.env.AUTHCORE_ISSUER ?? 'http://localhost:8080'
  const audience = process.env.AUTHCORE_AUDIENCE ?? 'authcore'
  const port = Number(process.env.PORT ?? 4000)
  app({ issuer, audience }).listen(port, () =>
    console.log(`Accepting AuthCore tokens from ${issuer} for ${audience} on http://localhost:${port}`),
  )
}
