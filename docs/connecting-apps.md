# Connecting your apps

How your own apps work with AuthCore: a web or mobile app that logs users in through its API, and your APIs that accept its tokens.

**The API's reference:**
- the endpoints, with what each takes and returns, in the [backend README](../backend/README.md#api-reference);
- [`openapi.json`](openapi.json), the same as an OpenAPI 3 file, attached to every release, for code generators and API tools;
- Swagger UI at `/swagger-ui.html`, while the API runs in development.

## Contents

- [Your APIs: accepting AuthCore's tokens](#your-apis-accepting-authcores-tokens)
- [Your web app](#your-web-app)
- [Your mobile app, or a script](#your-mobile-app-or-a-script)
- [What AuthCore doesn't do](#what-authcore-doesnt-do)

## Your APIs: accepting AuthCore's tokens

Your APIs check AuthCore's access tokens themselves, with its public keys, in any language. They need no secret, and don't call AuthCore for each request. The token tells them who the user is: their id, email, name and roles.

[Checking AuthCore tokens in your API](checking-tokens.md) explains what to check, with examples for Spring Boot, Node, Python, Go and .NET. [`examples/node-api/`](../examples/node-api/) is a small working API.

## Your web app

AuthCore comes with a web app for every page a user needs. To build your own instead, or another app beside it, follow the rules in the backend README's [How it works](../backend/README.md#how-it-works). In short:

1. **Allow its address.** Add its origin to `CORS_ALLOWED_ORIGINS` on the API, e.g. `https://shop.example.com`. The API refuses browser requests from any other origin.
2. **Serve it on the API's domain:** `shop.example.com` with `api.example.com`. The refresh cookie is then first-party. On another domain it's a third-party cookie, which Safari blocks.
3. **Keep the access token in memory,** never in `localStorage`, and send it as `Authorization: Bearer <token>`.
4. **Send the cookies to `/api/v1/auth`:** `fetch(..., { credentials: "include" })` for logging in, refreshing and logging out. The refresh token is an HttpOnly cookie your code never sees.
5. **Refresh** with `POST /api/v1/auth/refresh` when the page loads and when a request answers `401 TOKEN_EXPIRED`. Let one refresh run at a time: each refresh token works once.
6. **Ask for the second factor** when the login answers `secondFactorRequired`: send the code with its `challenge` to `POST /api/v1/auth/login/2fa`.
7. **Read `GET /api/v1/auth/settings`** before the login page: it says whether Google sign-in is on, gives the CAPTCHA's site key, and the lifetimes your pages can mention.
8. **Decide by each error's `code`,** such as `INVALID_CREDENTIALS` or `ACCOUNT_LOCKED`, not by its text: see [Errors](../backend/README.md#errors).

**The links in AuthCore's emails open `FRONTEND_URL`.** Whatever is served there needs these pages:

| Page | Gets | Sends it to |
|---|---|---|
| `/verify-email?token=...` | the email verification link | `POST /api/v1/auth/email-verification/confirm` |
| `/undo-email-change?token=...` | the undo link, sent to the old address | `POST /api/v1/auth/email-change/undo`, with a new password |
| `/login/google#code=...` | the return from Google sign-in | `POST /api/v1/auth/oauth2/exchange` |

The other emails have codes the user types into your app. The simplest way is to keep AuthCore's web app at `FRONTEND_URL` for these pages, and for the account and admin pages.

## Your mobile app, or a script

A request without an `Origin` header, as from a mobile app or a script, isn't limited by `CORS_ALLOWED_ORIGINS`. The same rules apply otherwise:
- **Keep the cookies** the login sets, in the app's secure storage, and send them back to `/api/v1/auth`, as a browser would:
  - `refreshToken`, to refresh;
  - `deviceId`, which recognizes the device. Without it, every login sends the user a "new sign-in" email.
- **Sign in with Google** is built for the web app: it returns to `FRONTEND_URL/login/google`.

## What AuthCore doesn't do

- **It isn't a single sign-on provider.** It doesn't implement OAuth 2 or OpenID Connect for other apps to "log in with AuthCore": your apps use its API, as above.
- **No management API, events or webhooks.** Your backends can't create users or hear about sign-ups. Admins manage users in the admin pages, or through the [admin API](../backend/README.md#admin-endpoints) with an admin's access token and password.
- **No user import.** Users register themselves.
