# Every setting

Every setting of AuthCore's three services, in one place, with the service each one goes to. Each is an environment variable.

**With the [install kit](../deploy/compose/README.md),** you set only a few of these, in `.env`: the kit fills in the rest. The last section lists the settings only the kit has.

**Where each setting goes:**
- **API:** the backend, `backend/` (image `api-<version>`);
- **Email:** the notification service, `notification-service/` (image `notification-<version>`);
- **Web:** the web app, `frontend/` (image `web-<version>`).

**Development and production.** The Java services run the `dev` profile by default, with defaults that match the repository's `docker-compose.yml`. Their Docker images run `prod` (`SPRING_PROFILES_ACTIVE=prod`). In `prod`, settings marked **required** have no default: if one is missing, the service doesn't start, and its log names every missing setting.

## Contents

- [Settings that must match](#settings-that-must-match)
- [Addresses](#addresses)
- [Your brand](#your-brand)
- [Sign-up and sign-in](#sign-up-and-sign-in)
- [Tokens and keys](#tokens-and-keys)
- [Lifetimes](#lifetimes)
- [Database](#database)
- [Redis](#redis)
- [RabbitMQ](#rabbitmq)
- [Sending email](#sending-email)
- [Servers](#servers)
- [Only in the install kit](#only-in-the-install-kit)

## Settings that must match

Some settings go to more than one service, or must agree with something outside AuthCore:

| Setting | Must be |
|---|---|
| `NOTIFICATION_PAYLOAD_KEY` | The same on the API and the notification service. Otherwise no email can be read, and every one goes to the dead-letter queue. |
| `APP_NAME` | The same on all three services, or your users see two names. |
| `API_URL` (Web) | The API's public address, usually the same as the API's `PUBLIC_URL`. |
| `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` (API) | Where the web app is served. |
| `CAPTCHA_SITE_KEY`, `CAPTCHA_SECRET_KEY` (API) and `CAPTCHA_ENABLED` (Web) | Set together: the keys turn the CAPTCHA on, and `CAPTCHA_ENABLED=true` lets the web app load it. |
| `PUBLIC_URL`, `JWT_AUDIENCE` (API) | What your other APIs check in every token. Tell them when you change it. |

## Addresses

| Setting | On | Default | What it's for |
|---|---|---|---|
| `PUBLIC_URL` | API | `http://localhost:8080` (dev); **required** | Where the API is reachable from outside, e.g. `https://api.example.com`. The tokens' issuer, and where other apps find the keys. Choose it once: changing it makes every token invalid. |
| `FRONTEND_URL` | API | `http://localhost:3000` (dev); **required** | The web app's address. The links in emails point there. |
| `CORS_ALLOWED_ORIGINS` | API | `http://localhost:3000,http://localhost:5173` (dev); **required** | The browser apps allowed to call the API: exact origins, separated by commas, never `*`. |
| `API_URL` | Web | **required** | The API's public address, as the browser reaches it. |
| `AUTH_COOKIE_SECURE` | API | `true` | The cookies' `Secure` flag. Browsers accept it on `http://localhost` too, so keep it on. |
| `AUTH_COOKIE_SAME_SITE` | API | `Strict` | `None` only if the web app and the API are on different domains (needs HTTPS). Serve them as `app.` and `api.` of one domain instead: Safari blocks the cookie otherwise. |
| `FORWARD_HEADERS_STRATEGY` | API | `none` | `native` behind a reverse proxy, so each user's own IP address is used for rate limits. Keep `none` without one. |

## Your brand

How to use these: [Customising AuthCore](customising.md).

| Setting | On | Default | What it's for |
|---|---|---|---|
| `APP_NAME` | API, Email, Web | `AuthCore` | Your app's name: in the web app, the emails, their subjects and sender, authenticator apps and the API docs. At most 64 characters. |
| `TOTP_ISSUER` | API | `APP_NAME` | The name authenticator apps show, if it mustn't be `APP_NAME`. |
| `LOGO_URL` | Web | AuthCore's shield | The web app's logo: an `https://` address, or the path of a file mounted under `/usr/share/nginx/html`. |
| `EMAIL_LOGO_PATH` | Email | AuthCore's logo | The emails' logo: a PNG or JPEG file in the container, at most 1 MB. |
| `TEMPLATES_PATH` | Email | none | A folder of email templates that replace the built-in ones of the same name. See [TEMPLATES.md](../notification-service/TEMPLATES.md). |
| `MAIL_FROM_NAME` | Email | `APP_NAME` | The sender's name. |

## Sign-up and sign-in

| Setting | On | Default | What it's for |
|---|---|---|---|
| `AUTH_ADMIN_EMAILS` | API | none | Emails that become admins, separated by commas. A listed user can't be demoted. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | API | none: Google sign-in is off | [Sign in with Google](../backend/README.md#sign-in-with-google). |
| `CAPTCHA_SITE_KEY`, `CAPTCHA_SECRET_KEY` | API | none: no CAPTCHA | Cloudflare Turnstile's keys, for a CAPTCHA on sign-up. See [the CAPTCHA](../backend/README.md#the-captcha-on-registration). |
| `CAPTCHA_ENABLED` | Web | `false` | `true` with the CAPTCHA on, so the web app's Content Security Policy lets Turnstile load. |

## Tokens and keys

Generate new keys for production, and keep them safe, apart from the database's backups.

| Setting | On | Default | What it's for |
|---|---|---|---|
| `JWT_SIGNING_KEYS` | API | a key the API makes, in dev; **required** | The RSA keys that sign the access tokens: paths of PEM files, separated by commas. The first one signs. See [Signing keys](../backend/README.md#signing-keys). |
| `JWT_AUDIENCE` | API | `authcore` | The tokens' `aud`: one or more names, separated by commas. Give each environment its own. |
| `JWT_ISSUER` | API | `PUBLIC_URL` | Another `iss`, only if it mustn't be `PUBLIC_URL`. |
| `JWT_SECRET_KEY` | API | **required**, also in dev | For what the API reads back itself, never an access token: the step between the password and the two-factor code, the Google sign-in, and the hashes of the emailed codes and links. Changing it makes the codes and links already sent stop working. Base64, at least 32 bytes: `openssl rand -base64 48`. |
| `TOTP_ENCRYPTION_KEY` | API | **required**, also in dev | Encrypts the two-factor secrets. Base64, exactly 32 bytes: `openssl rand -base64 32`. **Never change or lose it:** everyone's two-factor codes would stop working. |
| `NOTIFICATION_PAYLOAD_KEY` | API, Email | a built-in key in dev; **required** | Encrypts the codes and links in each email message. Base64, exactly 32 bytes, the same on both. To change it, follow [the runbook](../notification-service/RUNBOOK.md#changing-notification_payload_key). |

## Lifetimes

How long tokens, sessions, codes and links last. They're in the API's [`application.yml`](../backend/src/main/resources/application.yml) under `auth.lifetimes`, written like `15m`, `24h` or `7d`. Override one with an environment variable named after it, e.g. `AUTH_LIFETIMES_ACCESSTOKEN=10m`. The emails and the web app say them as they're set.

| Lifetime | Default | Environment variable |
|---|---|---|
| An access token | `15m` | `AUTH_LIFETIMES_ACCESSTOKEN` |
| A session without use, and at most | `7d`, `30d` | `AUTH_LIFETIMES_SESSIONIDLE`, `AUTH_LIFETIMES_SESSIONMAX` |
| A remembered device (no "new sign-in" email) | `90d` | `AUTH_LIFETIMES_REMEMBEREDDEVICE` |
| The email verification link | `24h` | `AUTH_LIFETIMES_VERIFICATIONLINK` |
| The password reset, account deletion and email change codes | `15m`, `10m`, `15m` | `AUTH_LIFETIMES_PASSWORDRESETCODE`, `AUTH_LIFETIMES_ACCOUNTDELETIONCODE`, `AUTH_LIFETIMES_EMAILCHANGECODE` |
| The link that undoes an email change | `7d` | `AUTH_LIFETIMES_EMAILCHANGEUNDOLINK` |
| Typing the two-factor code at login | `5m` | `AUTH_LIFETIMES_TWOFACTORLOGIN` |
| Signing in at Google, and the code the web app exchanges after | `5m`, `1m` | `AUTH_LIFETIMES_GOOGLESIGNIN`, `AUTH_LIFETIMES_GOOGLESIGNINHANDOVER` |

## Database

| Setting | On | Default | What it's for |
|---|---|---|---|
| `DB_TYPE` | API | `mysql` | `mysql` (8.4 or newer) or `postgresql` (14 or newer). |
| `DB_HOST` | API | `localhost` (dev); **required** | |
| `DB_PORT` | API | by type: `3306` or `5432` (`3307` or `5433` in dev) | |
| `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` | API | `auth` (dev); **required** | |
| `DB_SSL_MODE` | API | the driver's: TLS if offered, certificate unchecked | `disabled`, `preferred`, `required`, `verify-ca` or `verify-identity`. Use `verify-identity` over a network. |
| `DB_URL` | API | none | A whole JDBC URL, replacing the settings above. |
| `DB_POOL_SIZE` | API | `10` | Connections per server of the API. |

## Redis

The API keeps its rate limits in Redis, and the notification service the ids of the emails it sent.

| Setting | On | Default | What it's for |
|---|---|---|---|
| `REDIS_HOST`, `REDIS_PORT` | API, Email | `localhost`, `6379`; the host is **required** | |
| `REDIS_PASSWORD` | API, Email | none; **required** | |
| `REDIS_SSL_ENABLED` | API, Email | `false` | TLS to Redis. |
| `REDIS_DATABASE` | Email | `1` | Keep it apart from the API's database (0). With only database 0, set `0`: the keys can't collide. |

## RabbitMQ

The API hands its emails to the notification service through RabbitMQ. [deploy/README.md](../deploy/README.md) explains the production setup.

| Setting | On | Default | What it's for |
|---|---|---|---|
| `RABBITMQ_HOST` | API, Email | `localhost`; **required** | |
| `RABBITMQ_PORT` | API, Email | `5672`; `5671` in prod | |
| `RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD` | API, Email | `guest` (dev); **required** | One user per service: `authcore-api` and `authcore-notification`, from `deploy/rabbitmq/setup.sh`. |
| `RABBITMQ_VIRTUAL_HOST` | API, Email | `/` | `authcore` in production. |
| `RABBITMQ_SSL_ENABLED` | API, Email | `false`; `true` in prod | TLS to RabbitMQ. |

## Sending email

| Setting | On | Default | What it's for |
|---|---|---|---|
| `MAIL_HOST`, `MAIL_PORT` | Email | Mailpit, `localhost:1025` (dev); **required**, port `587` | Your mail provider's SMTP server. In prod it must offer STARTTLS. See [Sending real email](../notification-service/README.md#sending-real-email). |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | Email | `dev` (dev); **required** | |
| `MAIL_FROM` | Email | `noreply@authcore.local` (dev); **required** | The sender's address. |
| `NOTIFICATION_RETRY_DELAYS` | Email | `10s,1m,10m` | The wait before each new try, while the mail server fails. |

## Servers

| Setting | On | Default | What it's for |
|---|---|---|---|
| `SPRING_PROFILES_ACTIVE` | API, Email | `dev`; `prod` in the images | |
| `SERVER_PORT` | API | `8080` | The API. |
| `MANAGEMENT_PORT` | API, Email | `8081` (API), `8082` (Email) | Health checks and metrics. Keep them inside your network. |
| `API_DOCS_ENABLED` | API | `true`; `false` in prod | `/v3/api-docs` and Swagger UI. |
| `CLEANUP_CRON` | API | `0 7 * * * *`, hourly | When expired sessions, tokens and codes are deleted. |

The web app's image listens on 8080, and answers `/healthz` for health checks.

## Only in the install kit

The [install kit](../deploy/compose/README.md)'s `.env` sets the services' settings from these:

| Setting | Default | What it's for |
|---|---|---|
| `APP_DOMAIN`, `API_DOMAIN` | asked by `setup.sh` | The web app's and the API's domains. The kit sets `PUBLIC_URL`, `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` and `API_URL` from them. |
| `ACME_EMAIL` | asked by `setup.sh` | Let's Encrypt's notices about the certificates. |
| `AUTHCORE_IMAGE`, `AUTHCORE_VERSION` | `authcore`, `2.0` | Which images to run. A name without a slash is built on the server; a Docker Hub repository such as `you/authcore` is pulled. |
| `BACKUP_TIME`, `BACKUP_KEEP` | `02:30` (UTC), `7` | When the nightly backup runs, and how many are kept. |
| `BACKUP_USER` | set by `setup.sh` | The user and group that own the backups. |
| `API_MEMORY`, `NOTIFICATION_MEMORY` | `1g`, `512m` | Each Java service's memory limit. |
| `RABBITMQ_ADMIN_PASSWORD`, `RABBITMQ_API_PASSWORD`, `RABBITMQ_NOTIFICATION_PASSWORD` | generated by `setup.sh` | RabbitMQ's `admin`, and each service's user. |
