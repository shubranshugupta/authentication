# Changelog

What changed in each release of AuthCore. Versions follow [semantic versioning](https://semver.org): see [Versions and upgrades](docs/upgrading.md) for what that promises, and how to upgrade.

Each release's images are on Docker Hub as `<DOCKERHUB_USERNAME>/authcore:api-<version>`, `web-<version>` and `notification-<version>`, and its API description, `openapi.json`, is attached to the release on GitHub.

## [Unreleased]

## [2.0.0] - 2026-12-17

AuthCore can now be run by any company, as its own: on MySQL or PostgreSQL, with its own name, logo and emails, with tokens its other APIs can check, and with an install kit for one server.

**This release breaks compatibility with 1.0.0:** read [Upgrading from 1.0.0](docs/upgrading.md#from-100-to-200) first. In short, it needs a new database, every user logs in again, and tokens identify users by a UUID.

### Added

- **PostgreSQL**, as well as MySQL, picked with `DB_TYPE`. Each database has its own migrations, and a test keeps their schemas the same. CI runs every backend and end-to-end test on both.
- `DB_SSL_MODE` for TLS to the database, and `DB_URL` for a whole JDBC URL.
- **Your brand,** without changing code:
  - `APP_NAME` names the app in the web app, the emails, their subjects and sender, authenticator apps and the API docs;
  - a logo for the web app (`LOGO_URL`) and the emails (`EMAIL_LOGO_PATH`);
  - your own email templates (`TEMPLATES_PATH`), with the built-in ones used for any you don't replace. Startup refuses a wrong logo or template, naming the file. See [TEMPLATES.md](notification-service/TEMPLATES.md).
- **A CAPTCHA on registration** (Cloudflare Turnstile): `CAPTCHA_SITE_KEY` and `CAPTCHA_SECRET_KEY` on the API, `CAPTCHA_ENABLED=true` on the web app.
- **`GET /api/v1/auth/settings`**: what a client needs before anyone logs in (Google sign-in on or off, the CAPTCHA, and the lifetimes its pages mention).
- **Tokens your other APIs can check:**
  - access tokens are signed with RS256, by the keys in `JWT_SIGNING_KEYS`, and can be rotated;
  - the public keys are at `/.well-known/jwks.json`, with a discovery document at `/.well-known/openid-configuration`;
  - the token says who the user is: `email`, `email_verified`, `name` and `roles`.
  - [Checking AuthCore tokens in your API](docs/checking-tokens.md) has examples for Spring Boot, Node, Python, Go and .NET, and [`examples/node-api/`](examples/node-api/) is a sample API that CI runs against AuthCore.
- **A public user id:** every user has a random UUID, which is the token's `sub`, the `id` in `GET /api/v1/users/me`, and the id in the admin API and pages.
- **Every lifetime in one place:** tokens, sessions, codes and links, in `application.yml` under `auth.lifetimes`. The emails and the web app say them as they're set.
- **An install kit for one server** ([`deploy/compose/`](deploy/compose/README.md)):
  - Docker Compose with HTTPS through Caddy, PostgreSQL, Redis and RabbitMQ;
  - `setup.sh`, which asks a few questions and generates every password and key;
  - `check.sh`, which checks the whole install;
  - nightly backups, and `restore.sh`.
- A plain-text part in every email, written from its HTML.
- A `HEALTHCHECK` in the API's and the notification service's images, and an uptime check documented for `/health`.
- Docs for adopters in [`docs/`](docs/README.md): every setting, customising, connecting your apps, the security model, and upgrading.
- `openapi.json` attached to every release, and kept in step with the API by a test.
- `SECURITY.md`, `CONTRIBUTING.md` and issue templates.

### Changed

- **Access tokens are signed with RS256** instead of HS256 with `JWT_SECRET_KEY`. `JWT_SECRET_KEY` now only signs the steps of a login that the API reads back itself.
- **The token's `sub` is the user's public id** (a UUID), not the database's number. The admin API's `{id}` is the public id too.
- **The token's issuer is `PUBLIC_URL`** by default, instead of `authcore`.
- **`PUBLIC_URL`, `JWT_SIGNING_KEYS` and `CORS_ALLOWED_ORIGINS` are required** in production.
- The lifetimes moved from `auth.jwt.*` to `auth.lifetimes.*`, written like `15m` or `7d`.
- **The MySQL migrations were squashed** into one `V1__schema.sql`, so a database made by 1.0.0 can't be upgraded.
- While RabbitMQ can't take messages, the outbox is tried less and less often, up to every 30 seconds, and the log says so once, instead of on every try.
- CI tests on Java 25, the version the images run. The web image's base images are pinned to exact versions.
- Every end-to-end test fails on a Content Security Policy violation.

### Removed

- `GET /api/v1/auth/providers`: use `GET /api/v1/auth/settings`, whose `google` field says the same.

## [1.0.0] - 2026-12-14

The first release:
- **Accounts:** registration with email verification; password reset, email change (with an undo link to the old address) and account deletion, confirmed with emailed codes.
- **Sessions:** short-lived JWT access tokens and single-use refresh tokens in an HttpOnly cookie, with a session per device.
- **Two-factor authentication** with an authenticator app and recovery codes, and sign-in with Google.
- **Protection:** Argon2id passwords, rate limits, security emails, and an audit log.
- **Admin pages and API.**
- **The web app**, accessible and in light and dark mode.
- **The notification service**, which sends the emails through a transactional outbox and RabbitMQ.
- Docker images for amd64 and arm64, health checks, metrics, alert rules and a runbook.

[Unreleased]: https://github.com/shubranshugupta/authentication/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/shubranshugupta/authentication/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/shubranshugupta/authentication/releases/tag/v1.0.0
