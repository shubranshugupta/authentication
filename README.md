# AuthCore

[![CI](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml/badge.svg)](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml)
[![CodeQL](https://github.com/shubranshugupta/authentication/actions/workflows/codeql.yml/badge.svg)](https://github.com/shubranshugupta/authentication/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Java 21](https://img.shields.io/badge/Java-21-orange)
![Spring Boot 4.2](https://img.shields.io/badge/Spring%20Boot-4.2-6db33f)
![React 19](https://img.shields.io/badge/React-19-61dafb)

**AuthCore is a complete, self-hosted authentication system: a REST API, the web app that uses it, and a service that sends its emails.** Sign-up with email verification, login with short-lived JWTs and refresh cookies, a session per device, two-factor authentication, sign-in with Google, password reset, email change, rate limits, security emails and admin tools: the parts every app needs and few want to write again.

![The AuthCore admin pages on a laptop, and the sessions page on a phone in dark mode](docs/images/hero.png)

## Contents

- [Why AuthCore](#why-authcore)
- [Screenshots](#screenshots)
- [Features](#features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Tests](#tests)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [License](#license)

## Why AuthCore

Authentication looks simple until you build it: tokens that can be revoked, refresh tokens that can be stolen, codes that can be guessed, emails that reveal who has an account, and an admin who locks someone out by accident. AuthCore handles those cases, in three parts that run on their own:

- **[`backend/`](backend/)**: the API. Spring Boot 4 and Java 21, with MySQL or PostgreSQL for data, Redis for rate limits, and RabbitMQ to hand its emails on. Any app can use it: a web app, a mobile app or another service.
- **[`frontend/`](frontend/)**: the web app. React 19 and TypeScript, with a page for everything the API does, from the first sign-up to the admin pages. It works on phones, in light and dark mode, and from the keyboard alone.
- **[`notification-service/`](notification-service/)**: sends the emails. Spring Boot 4, reading the API's messages from RabbitMQ, rendering them from its templates and sending them over SMTP, with retries while the mail server is down.

They're tested on their own and together: unit tests in each part, integration tests against real MySQL or PostgreSQL, Redis and RabbitMQ, contract tests that keep the API's email messages and the notification service in step, and end-to-end tests that drive a real browser through the web app against the real API.

## Screenshots

**Light and dark mode.** The app follows the system's theme, or the one you choose.

![The login page, half in light mode and half in dark mode](docs/images/themes.png)

**On a phone.** Every page fits a 360-pixel screen.

![Four phone screens: login, security, sessions and the admin user list](docs/images/phones.png)

**Two-factor authentication.** Scan the QR code with an authenticator app, type its code, and save the recovery codes.

![Setting up two-factor authentication: the QR code step, and the recovery codes after it](docs/images/two-factor.png)

**Sessions.** Every device you're logged in on, with its browser, IP address and last activity. Log out of any of them, or all.

![The sessions page, listing Chrome on Windows, Firefox on Linux and Safari on iPhone](docs/images/sessions.png)

**Admin.** All users at a glance, and per user: lock or unlock, log out everywhere, change the role, turn off two-factor authentication. Every action asks for the admin's own password.

![The admin user list, and one user's page with its actions](docs/images/admin.png)

The people in the screenshots are made up.

## Features

### Accounts

- Registration with an emailed verification link.
- Password reset, email change and account deletion, each confirmed with an emailed 8-digit code.
- An email change sends an undo link to the old address, which works for 7 days.
- Emailed codes and links are stored only as hashes. Each one works once, expires, and stops working after 5 wrong guesses.

### Logins and sessions

- Access tokens (JWT) last 15 minutes and stop working at once after a logout, a password change or an admin lock.
- Your own APIs can accept the same tokens. They're signed with RS256, and say who the user is and their role. Other services check them with the public keys AuthCore publishes, in any language, without a shared secret: see [Checking AuthCore tokens in your API](docs/checking-tokens.md).
- Refresh tokens live in an HttpOnly cookie and work once each. If a used one shows up again, someone has a copy, so all of the account's sessions end.
- One session per device. Users see where they're logged in and can log out of any device, or all of them.
- The web app keeps the access token in memory only, never in storage. A reload keeps you logged in, and logging out in one tab logs out every tab.

### Two-factor authentication

- Codes from any authenticator app (TOTP) at every login, set up with a QR code.
- Ten recovery codes, each working once, for a lost phone. Users can get a new set at any time.
- The secrets are encrypted in the database.

### Sign in with Google

- OpenID Connect with PKCE. On the first sign-in, a Google account joins the account with the same verified email, or creates a new one; after that, it's matched by Google's user ID.
- The owner is emailed when Google is linked to their account.
- Optional: off until you set a Google client ID and secret.

### Protection

- Passwords hashed with Argon2id, using OWASP's settings. Older bcrypt hashes still work and are upgraded at the next login.
- Rate limits on wrong passwords, code guesses, registrations and emails.
- Optional CAPTCHA on registration (Cloudflare Turnstile), so bots can't make accounts.
- Security emails to the owner: a login from a new device, a password or email change, two-factor authentication turned on or off, a recovery code used.
- Logins, password resets and verification emails answer the same way whether an email is registered or not, so they don't reveal who has an account.
- An audit log of security events.

### Admin

- A user list with roles and status: admin, two-factor on, locked, unverified.
- Lock and unlock accounts, log a user out everywhere, change roles, turn off two-factor authentication.
- Every action needs the admin's password, so a stolen token isn't enough. Admins can't lock or demote themselves, and admins listed in configuration can't be demoted.

### Web app

- A page for every feature, with clear messages for every error the API can return.
- Light and dark mode, and layouts for phone, tablet and desktop.
- Accessible: built to WCAG 2.1 AA, with a Lighthouse accessibility score of 100 on every public page in both themes, a "Skip to content" link, visible focus and full keyboard support.

### Your brand

- One setting, `APP_NAME`, names the app in the web app, the emails, their subjects and sender, authenticator apps and the API docs.
- Your logo in the web app and the emails, and your own email templates if you want them: the built-in ones are used for any you don't replace ([TEMPLATES.md](notification-service/TEMPLATES.md)).
- Every lifetime (tokens, sessions, codes and links) in one place in `application.yml`; the emails and pages say them as they're set.

### Operations

- Emails through a transactional outbox and RabbitMQ: never lost, retried while the mail server is down, and kept in a dead-letter queue when they can't be sent.
- Health checks and Prometheus metrics on a separate port, alert rules for the email path, and a [runbook](notification-service/RUNBOOK.md) for when they fire.
- JSON logs with a trace ID per request.
- OpenAPI documentation with Swagger UI, and an `openapi.json` with every release.
- MySQL or PostgreSQL, picked with one setting (`DB_TYPE`), with Flyway migrations for each and a test that keeps their schemas the same.
- A Docker image for each part: the API, the notification service, and the web app served by nginx with strict security headers.
- An install kit for one server: Docker Compose with HTTPS through Caddy, PostgreSQL, nightly backups, a restore script, and scripts that set it up and check it.
- A script that sets up RabbitMQ for production with a user per service, each allowed only what it needs.
- Releases published to Docker Hub for amd64 and arm64 when a version is tagged.
- CI on every pull request, CodeQL scanning and Dependabot updates.

## How it works

```mermaid
flowchart LR
    user([User]) --> web["Web app<br/>React · port 3000"]
    web -- "JSON over HTTPS<br/>access token in memory<br/>refresh token in an HttpOnly cookie" --> api["REST API<br/>Spring Boot · port 8080"]
    api --> db[("MySQL or PostgreSQL<br/>users, sessions,<br/>codes, email outbox")]
    api --> redis[("Redis<br/>rate limits")]
    api -- "emails, through<br/>the outbox" --> rabbit[["RabbitMQ"]]
    rabbit --> notification["Notification service<br/>Spring Boot"]
    notification --> smtp["SMTP<br/>verification codes,<br/>security emails"]
    api -.-> google["Google<br/>optional sign-in"]
```

Emails go out through their own service: the API writes each one to an outbox table in the same transaction as the change that caused it, publishes it to RabbitMQ, and the [notification service](notification-service/) renders and sends it, trying again while the mail server is down. An email is never lost, even if the API stops right after a sign-up.

A login, step by step:

1. The web app sends the email and password. If two-factor authentication is on, the API asks for a code first.
2. The API answers with an **access token**, a JWT valid for 15 minutes, and sets a **refresh token** in an HttpOnly cookie that scripts can't read.
3. The web app keeps the access token in memory and sends it with every request.
4. When the access token expires, or the page reloads, the web app trades the refresh token for a new pair. Each refresh token works once.
5. Logging out, changing the password or an admin lock ends the session in the database, and its tokens stop working at once.

The [backend README](backend/README.md#how-it-works) explains each part in detail.

## Tech stack

| | Backend | Notification service | Web app |
|---|---|---|---|
| Language | Java 21 | Java 21 | TypeScript (strict) |
| Framework | Spring Boot 4.2: Spring Security, Spring Data JPA, Actuator | Spring Boot 4.2: Spring Mail, Actuator | React 19, React Router |
| Data | MySQL 8.4 or PostgreSQL 14+, with Flyway; Redis 7.4 | Redis 7.4, to skip repeats | TanStack Query |
| Messaging | Spring AMQP, RabbitMQ 4 | Spring AMQP, RabbitMQ 4 | |
| Forms and validation | Jakarta Bean Validation | Jakarta Bean Validation | React Hook Form, Zod |
| UI | | Thymeleaf for the emails | Tailwind CSS 4, shadcn/ui (Radix) |
| Security | jjwt, Argon2id (Bouncy Castle), TOTP, AES-GCM for the emails' codes and links | AES-GCM | Access token in memory only |
| Tests | JUnit, Testcontainers | JUnit, Testcontainers | Vitest, Testing Library, MSW, Playwright, axe |
| Build | Maven, Docker | Maven, Docker | Vite, Docker with nginx |

## Quick start

You need **Java 21** or newer (CI and the images use 25), **Node 24** and **Docker**.

**1. Start the backend**

```bash
git clone https://github.com/shubranshugupta/authentication.git
cd authentication/backend
cp env.properties.example env.properties   # then fill in JWT_SECRET_KEY and TOTP_ENCRYPTION_KEY
docker compose --env-file env.properties up -d
./mvnw spring-boot:run
```

`docker compose` starts MySQL, Redis, RabbitMQ, the notification service (its image is built the first time, which takes a few minutes) and [Mailpit](https://mailpit.axllent.org), which catches every email. The API runs at http://localhost:8080, with interactive docs at http://localhost:8080/swagger-ui.html. The [backend README](backend/README.md#quick-start) explains each step, including how to generate the two keys, and how to use PostgreSQL instead of MySQL.

**2. Start the web app**, in a second terminal:

```bash
cd authentication/frontend
cp .env.example .env.local
npm install
npm run dev
```

**3. Try it.** Open http://localhost:3000 and create an account. The verification email, like every email in development, lands in Mailpit at http://localhost:8025.

To make yourself an admin, add your email to `AUTH_ADMIN_EMAILS` in `backend/env.properties` and restart the backend.

### Or run everything in Docker

Each part has its own image: `backend/Dockerfile` for the API, `notification-service/Dockerfile` for the notification service and `frontend/Dockerfile` for the web app. To build them all and run them with MySQL, Redis, RabbitMQ and Mailpit:

```bash
cd authentication
cp backend/env.properties.example backend/env.properties   # then fill in JWT_SECRET_KEY and TOTP_ENCRYPTION_KEY
docker compose --env-file backend/env.properties --profile app up -d --build
```

The web app is at http://localhost:3000, the API at http://localhost:8080 and Mailpit at http://localhost:8025.

**With PostgreSQL instead of MySQL,** add the PostgreSQL compose file. MySQL then doesn't start:

```bash
docker compose -f docker-compose.yml -f docker-compose.postgres.yml --env-file backend/env.properties --profile app up -d --build
```

| Image | Build | Serves | Main settings |
|---|---|---|---|
| API | `docker build -t authcore backend` | Port 8080, health and metrics on 8081 | Database, Redis, RabbitMQ, the two keys, the signing keys, `PUBLIC_URL` and `NOTIFICATION_PAYLOAD_KEY`; `APP_NAME` and the CAPTCHA keys: see the [backend README](backend/README.md#configuration) |
| Notification service | `docker build -t authcore-notification notification-service` | No API: health and metrics on 8082 | RabbitMQ, Redis, the mail server and `NOTIFICATION_PAYLOAD_KEY`; `APP_NAME`, the logo and templates: see its [README](notification-service/README.md#settings) |
| Web app | `docker build -t authcore-web frontend` | Port 8080, with nginx | `API_URL`, the API's public address; `APP_NAME`, `LOGO_URL` and `CAPTCHA_ENABLED`: see the [frontend README](frontend/README.md#docker-image) |

### Install on a server

[`deploy/compose`](deploy/compose/README.md) runs all of AuthCore on one Linux server: HTTPS through Caddy, PostgreSQL, nightly backups, and a script that builds the images and sets it all up. Point two domains at the server, then:

```bash
git clone --branch v2.0.0 --depth 1 https://github.com/shubranshugupta/authentication.git authcore
cd authcore/deploy/compose
./setup.sh
```

### Published images

Each release is published to Docker Hub as one repository, `<DOCKERHUB_USERNAME>/authcore`, with the part in the tag. All three are built for `linux/amd64` and `linux/arm64`:

| Tag | Image |
|---|---|
| `api-2.0.0`, `api-2.0`, `api-latest` | The API |
| `web-2.0.0`, `web-2.0`, `web-latest` | The web app |
| `notification-2.0.0`, `notification-2.0`, `notification-latest` | The notification service |

```bash
docker pull <DOCKERHUB_USERNAME>/authcore:api-latest
docker pull <DOCKERHUB_USERNAME>/authcore:web-latest
docker pull <DOCKERHUB_USERNAME>/authcore:notification-latest
```

To publish a release:

1. In [`CHANGELOG.md`](CHANGELOG.md), rename the **Unreleased** section to the version and the date, e.g. `## [2.1.0] - 2027-02-01`, and merge that into `main`.
2. Tag the commit on `main`, once its CI has passed, and push the tag:

```bash
git tag v2.1.0
git push origin v2.1.0
```

The [Release workflow](.github/workflows/release.yml) builds the three images and pushes them. It then creates the release on GitHub, with the version's section of the changelog as its notes, and [`docs/openapi.json`](docs/openapi.json) attached. Without that section, it stops before publishing anything.

A pre-release such as `v2.1.0-rc.1` gets only its own tags (`api-2.1.0-rc.1`, `web-2.1.0-rc.1`, `notification-2.1.0-rc.1`) and moves neither `2.1` nor `latest`. Its notes are its own section of the changelog, or the **Unreleased** section.

Setup, once, in the GitHub repository's **Settings → Secrets and variables → Actions**:

1. On Docker Hub, create a personal access token with **Read & Write** access (Account settings → Personal access tokens).
2. Add a **variable** `DOCKERHUB_USERNAME`: your Docker Hub username or organization.
3. Add a **secret** `DOCKERHUB_TOKEN`: the token.

The first release creates the `authcore` repository on Docker Hub if it doesn't exist yet. It is public unless your account makes new repositories private.

## Tests

| What | Where | Command |
|---|---|---|
| Backend unit and integration tests, against real MySQL, Redis and RabbitMQ | `backend/` | `./mvnw verify` |
| The same, against PostgreSQL | `backend/` | `./mvnw verify -DDB_TYPE=postgresql` |
| Notification service tests, against real RabbitMQ and Redis | `notification-service/` | `./mvnw verify` |
| Web app unit tests, against a fake backend | `frontend/` | `npm test -- --run` |
| End-to-end tests: the web app in Chromium against the real backend, with emails sent through the notification service | `frontend/` | `npm run e2e` |
| The sample API: another service accepting AuthCore's tokens, and refusing tampered, forged and expired ones | `examples/node-api/` | `npm test`, against a running backend and Mailpit |
| The alert rules, with `promtool` | `deploy/prometheus/` | `promtool test rules alerts_test.yml` |

Both Java services test against the sample messages in `contracts/email/`, so a change to the message on one side fails the other's tests too. CI runs all of the above on every pull request and every push to `main` (the backend and end-to-end tests once on each database, and the end-to-end tests a third time branded, with a logo, a replaced email template and the CAPTCHA on, against the web app's Docker image), and builds the three Docker images. The end-to-end tests need the backend and its Docker services running: see the [frontend README](frontend/README.md#end-to-end-tests).

## Project structure

```
authentication/
├── backend/                 The REST API
│   ├── src/main/java/       One package per area: auth, user, session, token, mfa, social, ratelimit, audit, notification, ...
│   ├── src/main/resources/  Configuration, and the Flyway migrations for MySQL and for PostgreSQL
│   └── Dockerfile
├── frontend/                The web app
│   ├── src/features/        The pages: auth, account, sessions, admin
│   ├── src/lib/             API client, auth state, form rules
│   ├── e2e/                 Playwright tests
│   ├── docker/              nginx config for the image
│   └── Dockerfile
├── notification-service/    Sends the emails, from a RabbitMQ queue, with their templates (RUNBOOK.md: when its alerts fire)
├── contracts/email/         Sample email messages both services are tested against
├── deploy/                  The install kit for one server (compose/), RabbitMQ setup (users, plugins), Prometheus alert rules and their tests
├── examples/node-api/       A small API of your own that accepts AuthCore's tokens, run against AuthCore in CI
├── docker-compose.yml       MySQL, Redis, Mailpit, RabbitMQ and the notification service; with --profile app, the API and web app too
├── docker-compose.postgres.yml  On top of it: PostgreSQL instead of MySQL
├── docs/                    The docs for running and building on AuthCore, openapi.json, the screenshots
├── .github/                 CI, releases, CodeQL, Dependabot and the issue templates
├── CHANGELOG.md             What changed in each release
├── CONTRIBUTING.md          Setting up, the checks, and pull requests
└── SECURITY.md              Reporting a vulnerability
```

## Documentation

**[The docs](docs/README.md)** list everything by what you're doing. The main pages:

- **[Installing on a server](deploy/compose/README.md)**: everything on one server with Docker Compose. Setup, checks, updates, backups and restoring, your brand, and changing passwords and keys.
- **[Every setting](docs/configuration.md)**: each setting of the three services, in one place.
- **[Customising AuthCore](docs/customising.md)**: your name, logo and emails, who can sign up, admins and lifetimes.
- **[Connecting your apps](docs/connecting-apps.md)**: your own web or mobile app on AuthCore's API.
- **[Checking AuthCore tokens in your API](docs/checking-tokens.md)**: for the developers of your other services. What a token says, what to check, and examples for Spring Boot, Node, Python, Go and .NET.
- **[Security model](docs/security.md)**: what AuthCore protects and how, and what you're responsible for.
- **[Versions and upgrades](docs/upgrading.md)**: what a version promises, and how to upgrade. The [changelog](CHANGELOG.md) lists each release.

And for each part:

- **[Backend README](backend/README.md)**: configuration, how emails leave through the outbox, how each feature works, the full API reference, running in production with Docker, signing keys, health checks and metrics.
- **[Frontend README](frontend/README.md)**: the pages, scripts, unit and end-to-end tests, accessibility, and the Docker image.
- **[Notification service README](notification-service/README.md)**: the message format, retries and dead letters, sending real email, settings and tests.
- **[Notification service runbook](notification-service/RUNBOOK.md)**: what to do when an email alert fires, and how to change `NOTIFICATION_PAYLOAD_KEY`.
- **[Deployment](deploy/README.md)**: RabbitMQ's users, plugins and TLS for production, and the Prometheus alert rules.
- **API docs**: Swagger UI at http://localhost:8080/swagger-ui.html while the backend runs, and [`docs/openapi.json`](docs/openapi.json).

**Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md). **A vulnerability:** see [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
