# AuthCore

[![CI](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml/badge.svg)](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](../LICENSE)

AuthCore is a stand-alone authentication service: a REST API that handles sign-up, login and everything around them, so that your apps don't have to. It's built with Spring Boot 4 and Java 21, stores its data in MySQL or PostgreSQL, uses Redis for rate limits, and hands its emails to the [notification service](../notification-service/) through RabbitMQ.

It covers:
- **Accounts:** registration with email verification, password reset, email change, account deletion.
- **Logins:** short-lived JWT access tokens with refresh cookies, one session per device, optional two-factor authentication, and optional sign-in with Google.
- **Protection:** rate limits, security emails to the account owner, an audit log.
- **Admin tools:** listing users, locking and unlocking accounts, changing roles.

This folder is the backend: an API only. The web app that uses it is next to it, in [`../frontend`](../frontend/README.md); any other app can use the API the same way.

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Emails](#emails)
- [How it works](#how-it-works)
- [API reference](#api-reference)
- [Running in production](#running-in-production)
- [Development](#development)

## Features

**Accounts**
- Registration with an emailed verification link, and an optional CAPTCHA (Cloudflare Turnstile).
- Password reset, email change and account deletion, each confirmed with an emailed 8-digit code.
- Emailed codes and links are stored only as hashes. Each works once, expires, and stops working after 5 wrong guesses.
- An email change sends an undo link to the old address, which works for 7 days.

**Logins and sessions**
- Access tokens (JWT) last 15 minutes. They stop working immediately after a logout, a password change or reset, or an admin lock.
- Refresh tokens live in an HttpOnly cookie and work once each. If an old one shows up again, the account's sessions all end, because someone has a copy.
- One session per device. Users can list their sessions and log out of any of them, or all.
- Optional two-factor authentication: codes from an authenticator app at every login, plus recovery codes. The secrets are encrypted.
- Optional sign-in with Google, using OpenID Connect with PKCE.
- Your app's name (`APP_NAME`) in the email subjects, authenticator apps and the API docs. Every lifetime (tokens, sessions, codes, links) is set in `application.yml`.

**Protection**
- Passwords are hashed with Argon2id, using OWASP's settings. Older bcrypt hashes still work, and are upgraded at the user's next login.
- Rate limits on wrong passwords, code guesses, registrations and emails.
- Security emails tell the owner about a login from a new device, a password or email change, two-factor authentication turned on or off, and more.
- Logins, password resets and verification emails answer the same way whether an email is registered or not. Only registration and email change refuse an address that's taken.
- Roles (`USER`, `ADMIN`), and an admin API whose actions need the admin's password.

**Operations**
- Emails go through a transactional outbox and RabbitMQ to the notification service: none is lost if the app stops right after a sign-up, and none is sent for a change that was rolled back.
- Health checks and Prometheus metrics, on a separate port, and alert rules for the email path ([deploy/](../deploy/README.md)).
- JSON logs with a trace id per request, and an audit log of security events.
- OpenAPI documentation with Swagger UI.
- MySQL or PostgreSQL, picked with one setting (`DB_TYPE`), with Flyway migrations for each.
- A Docker image, and CI with CodeQL and Dependabot.

**Built with:** Spring Boot 4.2 (Spring Security, Spring Data JPA, Spring AMQP, Actuator), Java 21, MySQL 8.4 or PostgreSQL 14+ with Flyway, Redis 7.4, RabbitMQ 4, jjwt, Bouncy Castle (Argon2), springdoc-openapi, and Testcontainers for the tests.

## Quick start

You need **Java 21** or newer and **Docker**. Maven is included as the wrapper: `./mvnw`, or `mvnw.cmd` on Windows.

**1. Get the code**

```bash
git clone https://github.com/shubranshugupta/authentication.git
cd authentication/backend
```

Every command below runs in the `backend` folder.

**2. Create `env.properties`** in the `backend` folder. It's git-ignored, so your keys stay out of the repository.

```bash
cp env.properties.example env.properties
```

Fill in the two required keys. `openssl` comes with Git Bash on Windows.

```bash
openssl rand -base64 48   # → JWT_SECRET_KEY: for what the app reads back itself, never an access token
openssl rand -base64 32   # → TOTP_ENCRYPTION_KEY: encrypts two-factor secrets. Keep it safe.
```

Everything else already has development defaults. The access tokens are signed with an RSA key, which the app makes at its first start, in `backend/dev-signing-key.pem` (git-ignored); production needs [keys of its own](#signing-keys).

**3. Start MySQL, Redis, Mailpit, RabbitMQ and the notification service**

```bash
docker compose --env-file env.properties up -d
```

- MySQL is on port **3307**, so it doesn't clash with a MySQL already installed on your machine. Redis is on 6379.
- **For PostgreSQL instead,** add `DB_TYPE=postgresql` to `env.properties`, and start compose with the PostgreSQL file too: `docker compose -f ../docker-compose.yml -f ../docker-compose.postgres.yml --env-file env.properties up -d`. PostgreSQL is then on port **5433**, and MySQL doesn't start.
- [Mailpit](https://mailpit.axllent.org) catches every email. Its inbox is at **http://localhost:8025**.
- **The [notification service](../notification-service/) sends the emails.** The app publishes them to RabbitMQ (web UI: http://localhost:15672, `guest`/`guest`), and the service sends them to Mailpit. Its image is built the first time, which takes a few minutes. In development, both use the same built-in key.
- Everything listens on `127.0.0.1` only.
- The compose file, `docker-compose.yml`, is at the repository's root, since it can run the web app too. Docker Compose finds it from this folder.

**4. Run the app**

```bash
./mvnw spring-boot:run
```

- The API is at **http://localhost:8080**, with interactive docs at **http://localhost:8080/swagger-ui.html**.
- Health checks and metrics are at http://localhost:8081/actuator/health.

**5. Try it**

Register:

```bash
curl -X POST http://localhost:8080/api/v1/auth/register -H "Content-Type: application/json" \
  -d '{"firstName": "Jane", "email": "jane@example.com", "password": "correct-horse-battery"}'
```

The verification email lands in Mailpit (http://localhost:8025). Its link opens the web app (`http://localhost:3000/verify-email?token=...`). If the [web app](../frontend/README.md) is running, click it and log in there. To stay with `curl`, copy the `token` from the link and confirm it yourself:

```bash
curl -X POST http://localhost:8080/api/v1/auth/email-verification/confirm \
  -H "Content-Type: application/json" -d '{"token": "PASTE_THE_TOKEN"}'
```

Log in. The answer has an `accessToken`, and the refresh token is saved in `cookies.txt`:

```bash
curl -c cookies.txt -X POST http://localhost:8080/api/v1/auth/login -H "Content-Type: application/json" \
  -d '{"email": "jane@example.com", "password": "correct-horse-battery"}'
```

Use the access token:

```bash
curl http://localhost:8080/api/v1/users/me -H "Authorization: Bearer PASTE_THE_ACCESS_TOKEN"
```

If you hit a rate limit while testing, clear the counters with `docker compose exec redis redis-cli flushdb`.

## Configuration

Every setting is an environment variable. In development, the app also reads `env.properties` from the folder it runs in (`backend/`), and environment variables take priority over it. In your IDE, set the run configuration's working directory to `backend/`.

**Profiles**

| Profile | Selected by | Settings come from |
|---|---|---|
| `dev` | the default | environment variables, then `./env.properties`, then defaults that match `docker-compose.yml`. SQL statements are logged. |
| `prod` | `SPRING_PROFILES_ACTIVE=prod`, the Docker image's default | environment variables only. The settings marked **required** have no defaults: if any is missing, the app doesn't start and names every missing one. Logs are JSON, the API docs are off, and email needs TLS. |

**Settings**

| Setting | Default | What it's for |
|---|---|---|
| **Database** | | |
| `DB_TYPE` | `mysql` | `mysql` (8.4 or newer) or `postgresql` (14 or newer). Anything else stops the startup. |
| `DB_HOST`, `DB_PORT` | `localhost` (dev); the port by type: `3307` or `5433` in dev, `3306` or `5432` in prod | `DB_HOST` is **required** in prod. |
| `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` | `auth` (dev) | **Required** in prod. |
| `DB_SSL_MODE` | the driver's: TLS when the server offers it, certificate unchecked | `disabled`, `preferred`, `required`, `verify-ca` or `verify-identity`, passed to the driver as its own parameter. Use `required` or `verify-identity` when the database is reached over a network. |
| `DB_URL` | none | A whole JDBC URL that replaces the settings above, for anything they can't say, such as a private CA's certificate (`?sslrootcert=...` for PostgreSQL). |
| `DB_POOL_SIZE` | `10` | Connections per server. All servers together must stay below the database's `max_connections` (MySQL: 151, PostgreSQL: 100 by default). |
| **Redis** | | |
| `REDIS_HOST`, `REDIS_PORT` | `localhost`, `6379` | Rate-limit counters. `REDIS_HOST` is **required** in prod. |
| `REDIS_PASSWORD` | none | **Required** in prod. |
| `REDIS_SSL_ENABLED` | `false` | TLS to Redis, in prod. |
| **Keys** | | |
| `JWT_SIGNING_KEYS` | a key the app makes, in dev | The RSA keys that sign the access tokens: paths of PEM files, separated by commas. The first one signs. **Required** in prod. See [Signing keys](#signing-keys). |
| `JWT_SECRET_KEY` | none | **Required.** For what the app reads back itself, never an access token: it signs the step between the password and the two-factor code, protects the Google sign-in, and keys the hashes of the emailed codes and links. Changing it makes the codes and links already sent stop working. Base64, at least 32 bytes. |
| `TOTP_ENCRYPTION_KEY` | none | **Required.** Encrypts the two-factor secrets: base64, exactly 32 bytes. If it changes or is lost, everyone's two-factor codes stop working. |
| **Tokens** | | |
| `PUBLIC_URL` | `http://localhost:8080` (dev) | Where this API is reachable from outside, e.g. `https://auth.example.com`. The access tokens' issuer (`iss`), and where other apps find the keys to check them: `PUBLIC_URL/.well-known/jwks.json`. **Required** in prod. Choose it once: changing it makes every access token invalid, and every app that checks them must be told. |
| `JWT_AUDIENCE` | `authcore` | The tokens' `aud`: one or more names, separated by commas. Every token names all of them; tokens without all of them are refused. Give each environment its own. |
| `JWT_ISSUER` | `PUBLIC_URL` | Another `iss`, only if it mustn't be `PUBLIC_URL`. Libraries that find the keys from the issuer then don't work. |
| **Email** | | |
| `NOTIFICATION_PAYLOAD_KEY` | a built-in key in dev; none in prod | Encrypts the codes and links in each email message. Base64, exactly 32 bytes, the same as the [notification service](../notification-service/)'s. **Required** in prod. |
| `RABBITMQ_HOST`, `RABBITMQ_PORT` | `localhost`, `5672` (dev); in prod `5671` with TLS | The broker the emails go through. `RABBITMQ_HOST` is **required** in prod. |
| `RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD`, `RABBITMQ_SSL_ENABLED` | `guest` (dev); TLS on in prod | The login is **required** in prod: `authcore-api`, from [`deploy/rabbitmq/setup.sh`](../deploy/README.md). |
| `RABBITMQ_VIRTUAL_HOST` | `/` | `authcore` in production. |
| **The web app** | | |
| `FRONTEND_URL` | `http://localhost:3000` (dev) | Where the links in emails point to. **Required** in prod. |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000,http://localhost:5173` (dev) | The browser apps allowed to call the API: exact origins, comma-separated, never `*`, e.g. `https://app.example.com`. **Required** in prod. |
| `AUTH_COOKIE_SECURE` | `true` | The cookies' `Secure` flag. Browsers accept secure cookies from `http://localhost`, so keep it on. |
| `AUTH_COOKIE_SAME_SITE` | `Strict` | `None` if the web app runs on a different domain from the API (needs HTTPS). |
| **Your brand** | | |
| `APP_NAME` | `AuthCore` | Your app's name, in the email subjects and the API docs' title. Give the [notification service](../notification-service/) and the web app the same one. At most 64 characters, no line breaks. |
| `TOTP_ISSUER` | `APP_NAME` | The name authenticator apps show for the account. |
| **Optional features** | | |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | empty: Google sign-in is off | See [Sign in with Google](#sign-in-with-google). |
| `CAPTCHA_SITE_KEY`, `CAPTCHA_SECRET_KEY` | empty: no CAPTCHA | See [The CAPTCHA on registration](#the-captcha-on-registration). |
| `AUTH_ADMIN_EMAILS` | empty | Comma-separated emails that become admins. See [Admin endpoints](#admin-endpoints). |
| **Server** | | |
| `SERVER_PORT` | `8080` | The API. |
| `MANAGEMENT_PORT` | `8081` | Health checks and metrics. Must differ from `SERVER_PORT`. |
| `FORWARD_HEADERS_STRATEGY` | `none` | `native` behind a reverse proxy. See [Running in production](#running-in-production). |
| `API_DOCS_ENABLED` | `true`; `false` in prod | `/v3/api-docs` and Swagger UI. |
| `CLEANUP_CRON` | `0 7 * * * *`, hourly | When expired sessions, tokens and old devices are deleted. |

**Lifetimes** aren't environment variables: they're in [`application.yml`](src/main/resources/application.yml), under `auth.lifetimes`, written like `15m`, `24h` or `7d`. Change them there and rebuild, or override one with an environment variable named like Spring's properties (dots become `_`, dashes go), e.g. `AUTH_LIFETIMES_ACCESSTOKEN=10m`. The app doesn't start if one is 0, or if a session could stay unused longer than it lasts at most. The emails and the web app say the lifetimes as they're set (the web app reads them from `GET /api/v1/auth/settings`).

| Setting | Default | What it is |
|---|---|---|
| `access-token` | `15m` | An access token (JWT) |
| `session-idle`, `session-max` | `7d`, `30d` | A session without use, and at most after the login |
| `remembered-device` | `90d` | A device not seen for this long gets a "new sign-in" email again |
| `verification-link` | `24h` | The link that verifies an email |
| `password-reset-code`, `account-deletion-code`, `email-change-code` | `15m`, `10m`, `15m` | The emailed codes |
| `email-change-undo-link` | `7d` | The link that undoes an email change |
| `two-factor-login` | `5m` | The time to type the two-factor code at login |
| `google-sign-in`, `google-sign-in-handover` | `5m`, `1m` | The time to sign in at Google, and the code the web app exchanges after |

## Emails

This app doesn't send emails itself: the [notification service](../notification-service/) does.

1. **The outbox.** Every email the app asks for is written to the `outbox_messages` table in the same transaction as the change that caused it. So an email goes out if and only if that change was saved, even if the app stops right after. The codes and links in it are encrypted with `NOTIFICATION_PAYLOAD_KEY`.
2. **The relay.** Every second, the relay publishes waiting rows to RabbitMQ (exchange `authcore.notifications`). It marks a row published only once RabbitMQ confirms it and has a queue to put it in. Several servers can run it at once.
3. **The notification service** takes the messages from its queue, renders them from its templates, and sends them over SMTP. It skips repeats, and tries again while the mail server is down.

**While RabbitMQ is down,** or before the notification service has created its queue, emails wait in the outbox and the app keeps working. Watch `authcore_outbox_oldest_seconds`; the log also reports emails that have waited more than an hour. Published rows are deleted after 7 days.

**The look of the emails, the sender, and the mail server** (Mailpit in development; Gmail or Amazon SES for real emails) are all the notification service's: see [its README](../notification-service/README.md#sending-real-email). `docker compose up -d` starts it, with RabbitMQ, for development.

## How it works

This section is for client developers: the rules your web or mobile app has to follow.

### Tokens and sessions

- Every login opens a **session**. It ends after 7 days without use, 30 days after the login, or when the user logs out of it (the default [lifetimes](#configuration)).
- The **access token** lasts 15 minutes. Send it as `Authorization: Bearer <token>`. It's a JWT signed with RS256, and its claims are:
  - `sub`, the user's public id (a UUID), and `email`, `email_verified`, `name` and `roles`;
  - `iss` (`PUBLIC_URL`), `aud` (`JWT_AUDIENCE`), `iat`, `exp` and `jti`;
  - `sid`, the session, and `ver`, the user's token version, for this app's own checks.

  Every request checks that the session still exists, so a logout works immediately.
- **Your other APIs can accept the same tokens,** and check them with the public keys at `PUBLIC_URL/.well-known/jwks.json`, without calling this app: see [Checking AuthCore tokens in your API](../docs/checking-tokens.md).
- The **refresh token** is an HttpOnly cookie on path `/api/v1/auth`. `POST /api/v1/auth/refresh` returns a new access token and replaces the cookie. Call it with `credentials: "include"` from a browser.
- A refresh token works **once**. If a used one shows up again, someone has a copy, so all of the user's sessions end. Two browser tabs refreshing at the same moment are fine: for 10 seconds, the replaced token still returns an access token, but no new cookie.
- **What ends sessions:**
  - a password reset, "log out of all devices", or an admin locking the account ends every session;
  - a password change ends every *other* session, and returns a new access token for this one;
  - an email change keeps every session.
- The endpoints under `/api/v1/auth` ignore the `Authorization` header, so an expired access token never gets in the way of refreshing it.
- **Other sites can't use the cookie.** A request from a page whose origin isn't in `CORS_ALLOWED_ORIGINS` is refused with `403` before it reaches the API (CORS), so another site can't make a browser refresh or log out. Requests without an `Origin` header, from scripts and apps, aren't affected.

### Emailed codes and links

| Email | Contains | Valid for, by default |
|---|---|---|
| Verify your email | a link to `FRONTEND_URL/verify-email?token=...` | 24 hours |
| Password reset | an 8-digit code | 15 minutes |
| Delete account | an 8-digit code | 10 minutes |
| Confirm your new email | an 8-digit code, sent to the new address | 15 minutes |
| Your email was changed | a link to `FRONTEND_URL/undo-email-change?token=...`, sent to the old address | 7 days |

- **Links open pages of your web app.** The page sends the `token` to the API:
  - `/verify-email` sends it to `POST /api/v1/auth/email-verification/confirm`;
  - `/undo-email-change` sends it, with a new password, to `POST /api/v1/auth/email-change/undo`.
- **New codes:** a new code or link can be requested after 60 seconds, and it replaces the old one. A request made sooner gets the usual answer but sends nothing; the deletion endpoint answers `409` instead.
- **Wrong guesses:** after 5, a code stops working, and a new one has to be requested.

### Security emails

The owner is emailed when something happens to their account, with the time (UTC), the IP address and the device. These emails can't be turned off. Their subjects name your app (`APP_NAME`): with the default, they read as below.

| Subject | Sent when |
|---|---|
| New sign-in to your AuthCore account | a login from a device the account hasn't used in 90 days |
| Your AuthCore password was changed | the password was changed |
| Your AuthCore password was reset | the password was reset with an emailed code |
| You were logged out of AuthCore everywhere | a used refresh token showed up again |
| Your AuthCore email was changed | the email was changed (to the old address, with the undo link) |
| Two-factor authentication is on / off for your AuthCore account | it was turned on, or turned off by the user or an admin |
| A recovery code was used to sign in to AuthCore | a login with a recovery code |
| Google sign-in was added to your AuthCore account | the first Google sign-in to an existing account |

- **Devices** are recognized by the `deviceId` cookie, which every login sets: HttpOnly, path `/api/v1/auth`, kept for 90 days. Only its hash is stored. Mobile apps and scripts should keep it like a browser does, or every login counts as a new device.
- **New accounts:** the first login of an account less than a day old sends nothing.

### Changing the email

1. `POST /api/v1/users/me/email` with the current password and the new address. The new address gets a code. An address another account already has is refused with `409 USER_ALREADY_EXISTS`.
2. `POST /api/v1/users/me/email/confirm` with the code. The email changes, every device stays logged in, and codes sent to the old address stop working.
3. The old address gets an undo link, valid for 7 days. It changes the email back, sets a new password and ends every session. Without it, anyone who learned the password could take over the account by changing its email.

While the undo link works, the email can't change again (`409 EMAIL_CHANGE_REFUSED`), and no other account can use the old address.

### Two-factor authentication

Optional for every user. An authenticator app (Google Authenticator, Authy, 1Password, ...) shows a 6-digit code every 30 seconds (TOTP, RFC 6238), and every login needs one after the password.

**Turning it on**
1. `POST /api/v1/users/me/2fa/setup` with the current password. The answer has the `secret` to type into the app, and an `otpauthUri` your frontend shows as a QR code.
2. `POST /api/v1/users/me/2fa/enable` with the app's first `code`. The answer has 10 **recovery codes** (`xxxxx-xxxxx`), shown only this once. Each can replace an app code one time.

**Logging in**
1. `POST /api/v1/auth/login` answers `{"secondFactorRequired": true, "challenge": "..."}`, with no tokens and no cookies.
2. `POST /api/v1/auth/login/2fa` with the `challenge` and a `code`, from the app or a recovery code. The answer is a normal login's.

- **The challenge** lasts 5 minutes. A password change, a lock or "log out of all devices" in the meantime makes it expire (`401 TWO_FACTOR_LOGIN_EXPIRED`).
- **Wrong codes:** a wrong code is `401 INVALID_CREDENTIALS`. After 5 wrong codes in a row, no code is checked for 15 minutes (`429`). That limit holds even while Redis is down.
- **Each code works once.** The app's clock may be off by 30 seconds either way.
- **Turning it off** (`/2fa/disable`) and getting new recovery codes (`/2fa/recovery-codes`) need the password and a code.
- **Lost both the phone and the recovery codes?** An admin can turn it off.
- **A password reset doesn't turn it off.**

### Sign in with Google

On when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; `GET /api/v1/auth/settings` answers `"google": true` then, so the login page knows whether to show the button. In the [Google Cloud console](https://console.cloud.google.com), create an OAuth client of type **Web application** with this redirect URI: `http://localhost:8080/api/v1/auth/oauth2/callback/google` in development, `https://<your API host>/api/v1/auth/oauth2/callback/google` in production.

1. Your web app sends the browser to `GET /api/v1/auth/oauth2/authorization/google`. This is a page navigation, not `fetch`.
2. After Google, the browser comes back to `FRONTEND_URL/login/google#code=...`, or `#error=...`.
3. That page sends the `code` to `POST /api/v1/auth/oauth2/exchange` with `credentials: "include"`. The answer is a normal login's, or a two-factor challenge.

- **The code** works once, for one minute. It's in the URL fragment, so it never reaches a server log or a `Referer`.
- **Matching accounts:** a Google account is matched by Google's user id. On the first sign-in, only an email Google says is verified is used:
  - **no account has that email:** a new account is created, already verified, with a random password nobody knows (`hasPassword: false` in `GET /api/v1/users/me`). "Forgot password" sets a real one; it's needed to change the email, turn on two-factor authentication or delete the account;
  - **a verified account has it:** Google is linked to that account, and the owner is emailed;
  - **an unverified account has it:** Google takes it over and replaces its password, since anyone could have registered that address.
- **Errors after `#error=`:**
  - `EMAIL_NOT_VERIFIED`;
  - `ACCOUNT_LOCKED`;
  - `OTHER_GOOGLE_ACCOUNT`: the account is linked to a different Google account;
  - `EMAIL_UNAVAILABLE`: an email change to this address can still be undone;
  - `GOOGLE_SIGN_IN_FAILED`: cancelled, too old, or tampered with.

### The CAPTCHA on registration

Registration is open to anyone. To keep bots from making accounts, turn on a CAPTCHA, [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/): most people pass it without doing anything.

1. In Cloudflare's dashboard, add a Turnstile widget for your web app's domain, and set its two keys as `CAPTCHA_SITE_KEY` and `CAPTCHA_SECRET_KEY`.
2. Start the web app's image with `CAPTCHA_ENABLED=true`, so its Content Security Policy lets Turnstile load.

`GET /api/v1/auth/settings` then gives the site key, and `POST /api/v1/auth/register` needs `captchaToken`, the token the widget gives. A missing, wrong or used token is `400 CAPTCHA_FAILED`; while Cloudflare can't be reached, or refuses the secret key, it's `503 CAPTCHA_UNAVAILABLE` with `Retry-After`. Each token works once. Without the keys there's no CAPTCHA, and the prod profile warns at startup. For tests, Cloudflare's [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) always pass.

### Rate limits

Over a limit, the answer is `429 TOO_MANY_REQUESTS`, with a `Retry-After` header in seconds.

| What | Limit |
|---|---|
| Wrong passwords (login, password change, admin actions) | 5 per account from one IP in 15 minutes; 50 per account in an hour; 50 per IP in 15 minutes |
| Registrations | 20 per IP in an hour |
| Verification and password reset emails | 20 per IP and 10 per account in an hour, each |
| Deletion and email change codes | 10 per user in an hour, each |
| Confirming a verification link, undoing an email change, exchanging a Google code | 30 per IP in 15 minutes, each |
| Confirming a password reset | 30 per IP in 15 minutes; 10 per account from one IP in an hour |
| Two-factor codes at login | 30 per IP in 15 minutes; 5 wrong in a row per account, then 15 minutes without checks |

- **"Account"** means the email in the request, registered or not, so the limits don't reveal which emails exist. A successful login, reset or password change clears the account's count of wrong passwords.
- **If Redis is down,** nothing is rate limited and everything else keeps working. Emailed codes still allow only 5 guesses, since that count is in the database.

### Input rules

- **Passwords:** at least 12 characters and at most 72 bytes. Accented letters and emoji take 2–4 bytes each. The 72-byte cap exists because passwords set before the switch to Argon2id are still checked with bcrypt, which ignores anything longer.
- **Emails** are trimmed and lowercased: `Jane@Example.com` and `jane@example.com` are the same account.
- **Invalid input** returns `400` with an `errors` object that maps each field to its problem, for example `{"password": "must be at least 12 characters"}`.

## API reference

The interactive version is at http://localhost:8080/swagger-ui.html while the app runs in development. The same description is in [`docs/openapi.json`](../docs/openapi.json), and attached to every release, for code generators and API tools.

### Authentication

No access token needed.

| Endpoint | Body | What it does |
|---|---|---|
| `POST /api/v1/auth/register` | `firstName`, `lastName` (optional), `email`, `password`, `captchaToken` (with the [CAPTCHA](#the-captcha-on-registration) on) | Creates the account and emails a verification link |
| `POST /api/v1/auth/email-verification` | `email` | Emails a new verification link |
| `POST /api/v1/auth/email-verification/confirm` | `token` | Verifies the email |
| `POST /api/v1/auth/login` | `email`, `password` | Returns an `accessToken` and sets the refresh and device cookies, or returns a two-factor `challenge` |
| `POST /api/v1/auth/login/2fa` | `challenge`, `code` | Second step of a login with two-factor authentication |
| `GET /api/v1/auth/oauth2/authorization/google` | | Starts signing in with Google (a browser navigation) |
| `POST /api/v1/auth/oauth2/exchange` | `code` | Finishes signing in with Google |
| `POST /api/v1/auth/refresh` | (refresh cookie) | Returns a new access token and replaces the cookie |
| `POST /api/v1/auth/logout` | (refresh cookie) | Ends the session and deletes the cookie |
| `POST /api/v1/auth/password-reset` | `email` | Emails a reset code |
| `POST /api/v1/auth/password-reset/confirm` | `email`, `otp`, `password` | Sets the new password and ends every session |
| `POST /api/v1/auth/email-change/undo` | `token`, `password` | Changes the email back, sets a new password, ends every session |
| `GET /api/v1/auth/settings` | | What a web app needs before anyone logs in: `google` (whether Google sign-in is on), `captcha` (`{"provider": "turnstile", "siteKey": "..."}`, or `null`) and `lifetimes` (the times its pages mention, as ISO 8601 durations such as `PT15M` or `P7D`). Cached for 5 minutes. |

### The logged-in user

Needs `Authorization: Bearer <access token>`.

| Endpoint | Body | What it does |
|---|---|---|
| `GET /api/v1/users/me` | | The profile: `id` (the public id, the token's `sub`), `email`, `firstName`, `lastName`, `role` (`USER` or `ADMIN`), and `hasPassword` (false for an account made by signing in with Google, until "forgot password" sets one) |
| `PATCH /api/v1/users/me` | `firstName`, `lastName` (both optional) | Changes what's given. An empty `lastName` removes it. |
| `PUT /api/v1/users/me/password` | `currentPassword`, `newPassword` | Changes the password, logs out every other device, returns a new `accessToken` |
| `POST /api/v1/users/me/email` | `currentPassword`, `newEmail` | Emails a code to the new address |
| `POST /api/v1/users/me/email/confirm` | `otp` | Changes the email |
| `GET /api/v1/users/me/2fa` | | Whether two-factor authentication is on, and how many recovery codes are left |
| `POST /api/v1/users/me/2fa/setup` | `currentPassword` | Returns a new `secret` and `otpauthUri` |
| `POST /api/v1/users/me/2fa/enable` | `code` | Turns it on; returns 10 `recoveryCodes` |
| `POST /api/v1/users/me/2fa/disable` | `currentPassword`, `code` | Turns it off |
| `POST /api/v1/users/me/2fa/recovery-codes` | `currentPassword`, `code` | Returns 10 new `recoveryCodes`; the old ones stop working |
| `GET /api/v1/users/me/sessions` | | Where the user is logged in |
| `DELETE /api/v1/users/me/sessions/{id}` | | Logs that device out |
| `DELETE /api/v1/users/me/sessions` | | Logs out of every device, this one included |
| `POST /api/v1/users/me/deletion` | | Emails a deletion code |
| `POST /api/v1/users/me/deletion/confirm` | `otp`, `password` | Deletes the account |

### Public keys

For other apps that check the access tokens themselves ([how](../docs/checking-tokens.md)). No access token needed; both are cached for 5 minutes.

| Endpoint | What it returns |
|---|---|
| `GET /.well-known/jwks.json` | The public keys that check access tokens (a JWK Set), the signing one first |
| `GET /.well-known/openid-configuration` | The `issuer`, the key set's address (`jwks_uri`), and the tokens' claims |

### Admin endpoints

Need the access token of a user with the `ADMIN` role: without a token the answer is `401`, and for anyone else `403`. The actions that change something also need the admin's own password, so a stolen access token isn't enough for them.

`{id}` is the user's public id, a UUID: the `id` in the answers, and the `sub` of their tokens. Anything else is `400 INVALID_PARAMETER`.

| Endpoint | Body | What it does |
|---|---|---|
| `GET /api/v1/admin/users?page=0&size=20` | | Lists users (pages start at 0, at most 100 per page) |
| `GET /api/v1/admin/users/{id}` | | One user |
| `POST /api/v1/admin/users/{id}/lock` | `password` | Locks the account: ends its sessions, refuses its logins and password resets |
| `POST /api/v1/admin/users/{id}/unlock` | `password` | Unlocks it |
| `POST /api/v1/admin/users/{id}/logout` | `password` | Logs the user out of every device |
| `PUT /api/v1/admin/users/{id}/role` | `role` (`ADMIN` or `USER`), `password` | Promotes or demotes |
| `POST /api/v1/admin/users/{id}/2fa/disable` | `password` | Turns off the user's two-factor authentication and emails them. Check who's asking first: this lets the password alone into the account. |

- **A wrong admin password** is `403 WRONG_PASSWORD`, and counts toward the same limits as wrong passwords at login.
- **Admins can't lock or demote themselves** (`409 ADMIN_ACTION_REFUSED`).

**The first admins** come from `AUTH_ADMIN_EMAILS`. A listed email registers as `ADMIN`, and existing users with a listed email are promoted when the app starts. Removing an email from the list doesn't demote anyone, and while an email is listed, its user can't be demoted.

### Errors

Every error is a `ProblemDetail` ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)) with two extra fields: `code`, which is stable, and `msg`, a short text. **Clients should decide by `code`.**

```json
{
  "title": "Unauthorized",
  "status": 401,
  "detail": "The access token has expired.",
  "instance": "/api/v1/users/me",
  "code": "TOKEN_EXPIRED",
  "msg": "Token has expired"
}
```

| Status | Codes |
|---|---|
| 400 | `INVALID_INPUT` (with `errors`), `MALFORMED_BODY`, `MISSING_PARAMETER`, `INVALID_PARAMETER`, `MISSING_COOKIE`, `INVALID_CODE` (a code or link that's wrong, expired or used), `CAPTCHA_FAILED`, `BAD_REQUEST` |
| 401 | `AUTHENTICATION_REQUIRED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS` (also a wrong two-factor code), `TWO_FACTOR_LOGIN_EXPIRED` |
| 403 | `ACCOUNT_DISABLED` (email not verified), `ACCOUNT_LOCKED`, `ACCESS_DENIED`, `WRONG_PASSWORD` |
| 404 | `NOT_FOUND`, `USER_NOT_FOUND`, `SESSION_NOT_FOUND` |
| 405, 406, 415 | `METHOD_NOT_ALLOWED`, `NOT_ACCEPTABLE`, `UNSUPPORTED_MEDIA_TYPE` |
| 409 | `USER_ALREADY_EXISTS`, `TOKEN_ALREADY_EXISTS` (a code was sent less than a minute ago), `ADMIN_ACTION_REFUSED`, `EMAIL_CHANGE_REFUSED`, `TWO_FACTOR_ALREADY_ENABLED`, `TWO_FACTOR_NOT_SET_UP`, `TWO_FACTOR_NOT_ENABLED` |
| 429 | `TOO_MANY_REQUESTS` |
| 500 | `INTERNAL_ERROR`, with the request's `traceId`. The details are only in the server log, under that trace id. |
| 503 | `CAPTCHA_UNAVAILABLE`, with a `Retry-After` header |

## Running in production

**To run everything on one server,** use [the install kit](../deploy/compose/README.md): it sets up the settings below, HTTPS, the database and backups for you. This section is for running the API your own way.

### Docker

From the `backend` folder:

```bash
docker build -t authcore .
```

The image runs the `prod` profile as a non-root user, so it needs every **required** setting from [Configuration](#configuration), and a RabbitMQ with the notification service for its emails. The API listens on 8080, and health checks and metrics on 8081. Released images are on Docker Hub (the repository's `release.yml` publishes them for each version tag).

To try the image locally next to MySQL, Redis, Mailpit, RabbitMQ and the notification service, run this (for PostgreSQL, add `-f ../docker-compose.yml -f ../docker-compose.postgres.yml` after `docker compose`). It also builds and starts the web app's image, at http://localhost:3000. Stop the apps you run by hand (backend, notification service, `npm run dev`) first, since they use the same ports.

```bash
docker compose --env-file env.properties --profile app up -d --build
```

The web app's image is described in the [frontend README](../frontend/README.md#docker-image).

### Signing keys

The access tokens are signed with RSA keys (RS256), from the PEM files named in `JWT_SIGNING_KEYS`. Other apps check the tokens with the public halves, which the app publishes at `/.well-known/jwks.json`.

**Make a key** with `openssl`, and mount it read-only into the container (as a Docker or Kubernetes secret, for example):

```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out signing-key-2027-01.pem
```

```bash
JWT_SIGNING_KEYS=/run/secrets/signing-key-2027-01.pem
```

The file must hold an unencrypted PKCS#8 key (`-----BEGIN PRIVATE KEY-----`), as `openssl genpkey` writes it, of at least 2048 bits. Anything else stops the startup, naming the file and what's wrong with it. Each key's id (`kid`) is its thumbprint, so there's nothing else to set. Every server of the app needs the same files.

**To replace a key,** for example once a year, or at once if it leaked:

1. Make a new one, and put it **first**, keeping the old one after it: `JWT_SIGNING_KEYS=/run/secrets/new.pem,/run/secrets/old.pem`. Restart. New tokens are signed with the new key; tokens signed with the old one keep working.
2. Wait until the old tokens have expired: `auth.lifetimes.access-token`, 15 minutes by default. Apps that check tokens fetch the new key by themselves when they first see it.
3. Remove the old key from the list, and restart.

For a leaked key, skip the wait: remove it at once. Everyone whose token it signed has to refresh it, which the web app does by itself.

### Checklist

- **Set every required setting.** Generate new keys for production, back up `TOTP_ENCRYPTION_KEY`, and make the [signing keys](#signing-keys). Choose `PUBLIC_URL` for good: the apps that check tokens are told it. Set `CORS_ALLOWED_ORIGINS` to your web app's origin: production refuses to start without it.
- **Back up the database** (users, sessions, two-factor secrets, the outbox), and test a restore. The [install kit](../deploy/compose/README.md#backups) does it nightly. Without `TOTP_ENCRYPTION_KEY`, a restored database's two-factor secrets can't be read.
- **Keep the database, Redis and RabbitMQ on a private network.** Set `DB_SSL_MODE=verify-identity` (or at least `required`) when the database is reached over a network: by default the drivers use TLS when the server offers it, without checking its certificate. Redis TLS is `REDIS_SSL_ENABLED`, RabbitMQ's is on by default.
- **Keep the management port (8081) internal.** It needs no login. Don't route it through your reverse proxy, except the one [uptime check](#an-uptime-check) address.
- **Behind a reverse proxy, set `FORWARD_HEADERS_STRATEGY=native`.** Otherwise every user shares the proxy's IP address, and so its rate limits. Without a proxy, keep `none`, or clients could fake their address.
- **Web app on a different domain** from the API: set `AUTH_COOKIE_SAME_SITE=None` (this needs HTTPS), and list the app's origin in `CORS_ALLOWED_ORIGINS`.
- **Email:** run the notification service and RabbitMQ next to this app (its image is published with this one), with the **same new** `NOTIFICATION_PAYLOAD_KEY` on both. Set up RabbitMQ's users and TLS, and load the alert rules, as [deploy/README.md](../deploy/README.md) explains. `FRONTEND_URL` must be a URL your users can open: the links in the emails point there.
- **Don't roll back past the Argon2id upgrade.** Older versions can't read the new password hashes.

### Health checks and metrics

On `MANAGEMENT_PORT` (8081):

| Endpoint | Use it for |
|---|---|
| `/actuator/health/liveness` | Is the app alive? If not, restart it. |
| `/actuator/health/readiness` | Can it take requests? Needs the database. Not Redis: without Redis the app works, just without rate limits. Not RabbitMQ: without it, emails wait in the outbox. |
| `/actuator/health` | All checks, without details |
| `/actuator/prometheus` | Metrics for [Prometheus](https://prometheus.io) |

The Docker image's `HEALTHCHECK` asks `/actuator/health/readiness`, so `docker ps` shows the app as `healthy`, and Compose can wait for it (`depends_on: condition: service_healthy`).

#### An uptime check

To hear when the API is down without running Prometheus, let a free uptime service (UptimeRobot or Better Stack, for example) call it every few minutes. It emails you when the check fails.

Your reverse proxy makes the readiness check public under one address, and nothing else of port 8081. With Caddy:

```
api.example.com {
	handle /health {
		rewrite * /actuator/health/readiness
		reverse_proxy app:8081
	}
	reverse_proxy app:8080
}
```

With nginx: `location = /health { proxy_pass http://app:8081/actuator/health/readiness; }`.

`https://api.example.com/health` then answers `200` with `{"status":"UP",...}`, or `503` when the database can't be reached. It names the checks (`db`, `readinessState`) and their status, nothing more. Point the uptime service at it, and have it alert when it gets anything but `200`.

Besides the usual JVM, HTTP and connection-pool metrics:

| Metric | Counts |
|---|---|
| `authcore_audit_events_total{event, reason}` | every audit event, e.g. `event="LOGIN_FAILED", reason="WRONG_PASSWORD"` |
| `authcore_rate_limit_refused_total{limit}` | requests refused by a rate limit |
| `authcore_rate_limit_redis_failures_total` | Redis errors. Each one switches rate limits off for a few seconds, so alert on it. |
| `authcore_outbox_pending` | emails in the outbox not yet published to RabbitMQ |
| `authcore_outbox_oldest_seconds` | how long the oldest of them has waited. Alert when it stays above a few minutes. |
| `authcore_outbox_published_total{outcome}` | publishes to RabbitMQ that were confirmed (`published`) or will be tried again (`failed`). While they fail, the outbox is tried less and less often, up to every 30 seconds, and the log gets one warning when it starts failing and one line when it works again. |

### Logs

- **Trace ids:** every log line of a request carries its trace id. A `500` answer includes that id (`traceId`), so you can find the details in the log.
- **JSON in prod:** each line is a JSON object in [Elastic Common Schema](https://www.elastic.co/guide/en/ecs/current/index.html), ready for CloudWatch, Loki or Elasticsearch.
- **The audit log** is the logger `AUDIT`: one line per security event, with the user's id and IP address, never emails, passwords or tokens. For example: `LOGIN_FAILED userId=12 ip=203.0.113.7 reason=WRONG_PASSWORD`. The events are:
  - logins: `LOGIN_SUCCEEDED`, `LOGIN_FAILED`, `SECOND_FACTOR_REQUIRED`;
  - sessions: `LOGOUT`, `SESSION_ENDED`, `ALL_SESSIONS_ENDED`, `REFRESH_TOKEN_REUSED`;
  - account changes: `PASSWORD_RESET`, `PASSWORD_CHANGED`, `EMAIL_CHANGED`, `EMAIL_CHANGE_UNDONE`, `ACCOUNT_DELETED`;
  - two-factor: `TWO_FACTOR_ENABLED`, `TWO_FACTOR_DISABLED`, `RECOVERY_CODES_RENEWED`;
  - Google: `GOOGLE_SIGN_UP`, `GOOGLE_LINKED`;
  - admin actions: `PASSWORD_CONFIRMATION_FAILED`, `USER_LOCKED`, `USER_UNLOCKED`, `USER_LOGGED_OUT`, `ROLE_CHANGED`.

### Cleanup

Every hour (`CLEANUP_CRON`), a job deletes:
- expired sessions;
- used refresh tokens older than 7 days;
- expired codes and links;
- devices not seen for 90 days;
- outbox messages published more than 7 days ago.

Several servers can run it at the same time.

## Development

### Tests

```bash
./mvnw verify
```

The integration tests start a real database and Redis in containers with [Testcontainers](https://testcontainers.com), so Docker must be running. They don't need `env.properties`, and they never send real emails.

They run on MySQL. For PostgreSQL:

```bash
./mvnw verify -DDB_TYPE=postgresql
```

`SchemaParityTests` starts both databases in either case, and checks that their migrations build the same schema.

They also start RabbitMQ, and read the emails from the outbox, rendered with the notification service's own templates. Nothing is sent. GitHub Actions runs them on both databases on every pull request and every push to `main`, and also builds the Docker image. CodeQL scans the code, and Dependabot proposes dependency updates.

### Database migrations

[Flyway](https://documentation.red-gate.com/flyway) owns the schema, and Hibernate only validates the result. Each database has its own folder, and Flyway runs the one in use:

- [`db/migration/mysql`](src/main/resources/db/migration/mysql/)
- [`db/migration/postgresql`](src/main/resources/db/migration/postgresql/)

`V1__schema.sql` in each is the whole schema, with what every table and column is for: read the MySQL one to see it in one place.

**Every schema change is a new migration in both folders,** with the next number (`V2__...sql`, and so on) and the same meaning. `SchemaParityTests` fails if the two databases end up different. **Never edit or delete a migration that has already run.** Databases that ran it refuse to start without it.

### Project structure

Packages under `com.authcore.auth`, grouped by feature:

| Package | Contains |
|---|---|
| `auth` | registration, login, email verification, password reset, undoing an email change |
| `user` | the user entity, roles, the user repository |
| `user.account` | the user's own account: profile, password and email change, deletion |
| `user.admin` | the admin API, and the first admins from `AUTH_ADMIN_EMAILS` |
| `token` | the emailed codes and links |
| `session` | sessions, refresh tokens, known devices |
| `security` | Spring Security setup, access tokens, password hashing |
| `mfa` | two-factor authentication |
| `social` | signing in with Google |
| `ratelimit` | rate limits |
| `notification` | the email outbox (writer, relay to RabbitMQ, cleanup) and the security alerts |
| `audit` | the audit log |
| `common` | settings, error handling, validation, scheduling, API docs |

### Contributing

Contributions are welcome: see [CONTRIBUTING.md](../CONTRIBUTING.md). After a change to the API, write `docs/openapi.json` again (`./mvnw test -Dtest=ApiDocsTests -Dopenapi.write=true`) and commit it with the change: a test fails while it differs from the API.

## License

MIT. See [LICENSE](../LICENSE).
