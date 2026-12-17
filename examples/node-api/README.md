# A sample API that accepts AuthCore's tokens

A small Node API, standing in for one of your own services. It accepts AuthCore's access tokens, and checks each one itself with AuthCore's public keys, using [`jose`](https://github.com/panva/jose). It needs no secret of AuthCore's, and doesn't call AuthCore per request. [Checking AuthCore tokens in your API](../../docs/checking-tokens.md) explains what it checks, with examples in other languages.

| Route | Who gets in |
|---|---|
| `GET /me` | Any user with a valid token. Answers who the token is for: `id`, `email`, `emailVerified`, `name`, `roles`. |
| `GET /admin` | Users with the `ADMIN` role. Others get `403`. |

A missing, broken, tampered, forged or expired token gets `401`.

## Run it

With AuthCore's backend running (see its [README](../../backend/README.md#quick-start)):

```bash
npm install
AUTHCORE_ISSUER=http://localhost:8080 AUTHCORE_AUDIENCE=authcore npm start
```

It listens on port 4000 (`PORT`). `AUTHCORE_ISSUER` is AuthCore's `PUBLIC_URL`, and `AUTHCORE_AUDIENCE` one of the names in its `JWT_AUDIENCE`.

## Test it

The tests run against a real AuthCore and Mailpit: they register a user, confirm the email from Mailpit, log in, and send the token to the sample.

```bash
npm test
```

| Setting | Default | What it's for |
|---|---|---|
| `AUTHCORE_URL` | `http://localhost:8080` | AuthCore's API |
| `AUTHCORE_ISSUER` | `AUTHCORE_URL` | Its `PUBLIC_URL` |
| `AUTHCORE_AUDIENCE` | `authcore` | The audience the sample accepts |
| `MAILPIT_URL` | `http://localhost:8025` | Where the verification emails arrive |
| `SAMPLE_ADMIN_EMAIL` | none | An email in AuthCore's `AUTH_ADMIN_EMAILS`, to test the admin route too |

The expiry test runs when AuthCore's tokens last 30 seconds or less: start the backend with `AUTH_LIFETIMES_ACCESSTOKEN=5s`. CI runs these tests that way, with a signing key from a PEM file and two audiences.
