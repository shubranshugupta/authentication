# Security model

What AuthCore protects and how, the secrets you keep for it, what you're responsible for when you run it, and its limits. To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## Contents

- [What AuthCore protects, and how](#what-authcore-protects-and-how)
- [The secrets you keep](#the-secrets-you-keep)
- [What you're responsible for](#what-youre-responsible-for)
- [Limits to know about](#limits-to-know-about)

## What AuthCore protects, and how

**Passwords**
- Hashed with Argon2id, with OWASP's settings. Older bcrypt hashes still work, and are replaced at the next login.
- At least 12 characters, at most 72 bytes.
- Rate limits on wrong passwords, per account and per IP address.

**Sessions and tokens**
- **Access tokens** are JWTs signed with RS256. They last 15 minutes by default.
- **The API checks every request against its database,** so a logout, a password change or an admin lock works there at once.
- **Refresh tokens** are random, stored only as hashes, and work once each. If a used one shows up again, someone has a copy, so all of the account's sessions end, and the owner is emailed.
- **The refresh cookie** is HttpOnly, `Secure` and `SameSite=Strict`, and is only sent to `/api/v1/auth`. A browser request from an origin not in `CORS_ALLOWED_ORIGINS` is refused before it reaches the API, so another site can't use the cookie.
- **The web app keeps the access token in memory,** never in browser storage, where a script injected into the page could read it.

**Emailed codes and links**
- Stored only as keyed hashes (HMAC). A copy of the database doesn't give them away.
- Each works once, expires, and stops working after 5 wrong guesses. That count is in the database, so it holds even while Redis is down.
- A new one can be asked for after 60 seconds, and replaces the old one.

**Two-factor authentication**
- Codes from an authenticator app (TOTP), at every login, and 10 single-use recovery codes.
- The secrets are encrypted in the database (AES-GCM), and the recovery codes hashed.
- After 5 wrong codes in a row, no code is checked for 15 minutes, even while Redis is down.
- A password reset doesn't turn it off.

**Taking over an account**
- **An email change** needs the password and a code sent to the new address. The old address gets a link that changes it back, sets a new password and ends every session, for 7 days.
- **The owner is emailed** about a login from a new device, a password or email change, two-factor authentication turned on or off, a recovery code used, and Google linked to the account.
- **Logins, password resets and verification emails** answer the same way whether an email is registered or not, so they don't reveal who has an account. Registration and email change do refuse an address that's taken.

**Admins**
- Every admin action needs the admin's own password again, so a stolen access token isn't enough.
- Admins can't lock or demote themselves. Admins listed in `AUTH_ADMIN_EMAILS` can't be demoted.

**Emails on their way**
- The codes and links in each email message are encrypted (AES-256-GCM, with `NOTIFICATION_PAYLOAD_KEY`) from the moment the API writes it to the outbox until the notification service renders it. A message's data can't be moved onto another message.
- Neither service logs an email's address or its codes.

**The web app**
- A strict Content Security Policy: scripts only from the app itself, requests only to it and the API.
- `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy` on every response.
- No `dangerouslySetInnerHTML`, and no source maps in the image.

**Running it**
- Every container runs as a user without root.
- The audit log (the logger `AUDIT`) has one line per security event, with the user's id and IP address, never emails, passwords or tokens.
- In production, the services don't start with a required setting missing, and email is only sent over TLS.

## The secrets you keep

Generate new ones for every install, and keep them apart from the database's backups:

| Secret | What it protects | If it leaks |
|---|---|---|
| `JWT_SIGNING_KEYS` (the PEM files) | The access tokens. | Anyone can make access tokens your other APIs accept, for any user. [Replace the key](../backend/README.md#signing-keys) at once. |
| `TOTP_ENCRYPTION_KEY` | The two-factor secrets in the database. | With a copy of the database, someone can make anyone's two-factor codes. It can't be replaced without everyone setting up two-factor authentication again, so guard it: keep it out of the backups. |
| `JWT_SECRET_KEY` | The steps of a login, and the hashes of the emailed codes and links. | With a copy of the database, someone could work out the codes waiting in it. Change it: codes and links already sent stop working, and users ask for new ones. |
| `NOTIFICATION_PAYLOAD_KEY` | The codes and links in emails on their way. | With access to RabbitMQ or the outbox, someone can read them. [Change it](../notification-service/RUNBOOK.md#changing-notification_payload_key). |
| The database's, Redis's and RabbitMQ's passwords | Your users' data, the rate limits, the emails. | Change them. |
| Your mail provider's login | Sending email from your address. | Change it at the provider. |

## What you're responsible for

- **HTTPS** in front of the API and the web app, with HSTS. The [install kit](../deploy/compose/README.md) does this with Caddy.
- **A private network** for the database, Redis, RabbitMQ and the management ports (8081, 8082). Only the API's port and the web app's should be reachable from outside.
- **The real IP address of each user:** set `FORWARD_HEADERS_STRATEGY=native` behind a reverse proxy, and only then. Otherwise every user shares the proxy's address and its rate limits, or clients can fake theirs.
- **Backups,** kept off the server, and a restore you've tested. They hold your users' data: protect them like the database.
- **Updates.** Watch the releases, and update the three services together. A release that fixes a vulnerability says so in the [changelog](../CHANGELOG.md).
- **Your sender's domain:** SPF and DKIM, so the emails aren't marked as spam, and nobody else passes as you.
- **The admins.** Give the role to few people.

## Limits to know about

- **Your APIs accept a token until it expires,** up to 15 minutes after a logout or a lock. AuthCore's own API stops it at once. See [Logging out, locking and other changes](checking-tokens.md#logging-out-locking-and-other-changes).
- **While Redis is down, nothing is rate limited,** except the guesses at emailed codes and two-factor codes. The `authcore_rate_limit_redis_failures_total` metric counts Redis's errors: alert on it.
- **Registration is open to anyone.** The CAPTCHA keeps bots out, but it's optional.
- **Email is the way back into an account.** Whoever controls a user's mailbox can reset their password. Only two-factor authentication still stands in their way.
- **Passwords aren't checked against lists of leaked passwords.**
- **The audit log is a log,** not a table: keep your logs as long as you need the events.
