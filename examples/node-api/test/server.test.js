// The sample API against a real AuthCore: a user registers, confirms the email (from
// Mailpit) and logs in, and the sample accepts their token and refuses the wrong ones.
// Run AuthCore with a short AUTH_LIFETIMES_ACCESSTOKEN (e.g. 5s) to test the expiry too.
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT, decodeJwt, decodeProtectedHeader } from 'jose'
import { after, before, test } from 'node:test'
import { app } from '../server.js'

const AUTHCORE = process.env.AUTHCORE_URL ?? 'http://localhost:8080'
const ISSUER = process.env.AUTHCORE_ISSUER ?? AUTHCORE
const AUDIENCE = process.env.AUTHCORE_AUDIENCE ?? 'authcore'
const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025'
/** Registers as an admin (AUTH_ADMIN_EMAILS), if given. */
const ADMIN_EMAIL = process.env.SAMPLE_ADMIN_EMAIL
const PASSWORD = 'sample-password-12345'

let server
let sample

before(async () => {
  server = app({ issuer: ISSUER, audience: AUDIENCE }).listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  sample = `http://localhost:${server.address().port}`
})

after(() => server.close())

const call = (path, token) =>
  fetch(`${sample}${path}`, { headers: token === undefined ? {} : { Authorization: `Bearer ${token}` } })

async function post(path, body) {
  const response = await fetch(`${AUTHCORE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.ok(response.ok, `${path} answered ${response.status}`)
  return response.json()
}

/** The verification link's token, from the email Mailpit received. */
async function verificationToken(email) {
  const query = encodeURIComponent(`to:"${email}" subject:"Verify"`)
  for (let i = 0; i < 60; i++) {
    const found = (await (await fetch(`${MAILPIT}/api/v1/search?query=${query}`)).json()).messages?.[0]
    if (found) {
      const mail = await (await fetch(`${MAILPIT}/api/v1/message/${found.ID}`)).json()
      return /token=([^\s"<>&]+)/.exec(mail.Text)[1]
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`No verification email to ${email}`)
}

/** A verified user's access token. */
async function logIn(email) {
  await post('/api/v1/auth/register', { firstName: 'Sample', lastName: 'User', email, password: PASSWORD })
  await post('/api/v1/auth/email-verification/confirm', { token: await verificationToken(email) })
  return (await post('/api/v1/auth/login', { email, password: PASSWORD })).accessToken
}

const uniqueEmail = () => `sample-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`

test('accepts a token and reads who the user is from it', async () => {
  const email = uniqueEmail()
  const token = await logIn(email)

  const response = await call('/me', token)

  assert.equal(response.status, 200)
  const me = await response.json()
  assert.equal(me.email, email)
  assert.equal(me.emailVerified, true)
  assert.equal(me.name, 'Sample User')
  assert.deepEqual(me.roles, ['USER'])
  assert.match(me.id, /^[0-9a-f-]{36}$/)
  assert.equal((await call('/admin', token)).status, 403)
})

test('lets admins in where only admins may go', { skip: !ADMIN_EMAIL && 'set SAMPLE_ADMIN_EMAIL' }, async () => {
  const response = await call('/admin', await logIn(ADMIN_EMAIL))

  assert.equal(response.status, 200)
})

test('refuses no token, a broken one, a tampered one, and a forged one', async () => {
  const token = await logIn(uniqueEmail())
  const [header, payload, signature] = token.split('.')
  const claims = decodeJwt(token)
  // Someone else's id in the same token, with the same signature.
  const tampered = `${header}.${Buffer.from(JSON.stringify({ ...claims, sub: crypto.randomUUID() })).toString('base64url')}.${signature}`
  // Signed with a key of the forger's own, naming AuthCore's key.
  const { privateKey } = await generateKeyPair('RS256')
  const forged = await new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: decodeProtectedHeader(token).kid })
    .sign(privateKey)

  assert.equal((await call('/me')).status, 401)
  assert.equal((await call('/me', 'not-a-token')).status, 401)
  assert.equal((await call('/me', `${header}.${payload}.${signature}x`)).status, 401)
  assert.equal((await call('/me', tampered)).status, 401)
  assert.equal((await call('/me', forged)).status, 401)
})

test('refuses a token for another audience', async () => {
  const token = await logIn(uniqueEmail())
  const elsewhere = app({ issuer: ISSUER, audience: 'some-other-api' }).listen(0)
  await new Promise((resolve) => elsewhere.once('listening', resolve))
  try {
    const response = await fetch(`http://localhost:${elsewhere.address().port}/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(response.status, 401)
  } finally {
    elsewhere.close()
  }
})

test('refuses a token once it has expired', async (t) => {
  const token = await logIn(uniqueEmail())
  const { exp, iat } = decodeJwt(token)
  if (exp - iat > 30) return t.skip(`tokens last ${exp - iat}s here: set AUTH_LIFETIMES_ACCESSTOKEN=5s`)
  assert.equal((await call('/me', token)).status, 200)

  // jose allows no clock skew unless told to.
  await new Promise((resolve) => setTimeout(resolve, (exp * 1000 - Date.now()) + 1500))

  assert.equal((await call('/me', token)).status, 401)
})
