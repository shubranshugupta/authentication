# Versions and upgrades

What a version number promises, how to upgrade, and what changed between major versions.

## Contents

- [Versions](#versions)
- [What stays stable](#what-stays-stable)
- [Upgrading](#upgrading)
- [Going back](#going-back)
- [From 1.0.0 to 2.0.0](#from-100-to-200)

## Versions

AuthCore follows [semantic versioning](https://semver.org). The three services are released together, with one version:

- **A patch** (2.0.**1**): fixes only. Nothing to do but update.
- **A minor version** (2.**1**.0): new features. Everything that worked keeps working, with the same settings.
- **A major version** (**3**.0.0): something that worked changes. Its release notes and this page say what, and what to do.

Each release is listed in the [changelog](../CHANGELOG.md), and on GitHub with its `openapi.json`. Its images are on Docker Hub: `api-2.0.1`, `api-2.0` (the newest 2.0.x) and `api-latest`, and the same for `web-` and `notification-`.

## What stays stable

Within a major version, AuthCore doesn't break:
- **the API under `/api/v1`:** its endpoints, the fields they take and return, and the error `code`s;
- **the access tokens' claims,** and the public keys' addresses;
- **the settings:** their names and meaning;
- **the email templates' names and values,** so your own templates keep working;
- **the database:** each version's migrations update it, and a database is never made unusable by a minor version or a patch.

**New things can appear at any time:** an endpoint, a field in an answer, an error `code`, a claim in the token, a setting with a default. So clients must ignore fields they don't know, and treat an unknown error `code` by its HTTP status.

**Deprecation.** Before something is removed, it's marked deprecated in a minor version: in the changelog's **Deprecated** section, and as `deprecated` in `openapi.json`. It keeps working until the next major version at least, which removes it.

What isn't covered: anything not documented, the database's tables (use the API), the exact text of messages, the web app's pages and look, and the message between the API and the notification service (they're released together, so run the same version of both).

## Upgrading

1. **Read the release notes** of every version between yours and the new one.
2. **Take a backup** of the database.
3. **Update all three services** to the same version: the notification service first. The API updates the database when it starts.
4. **Check** that the API is healthy (`/actuator/health/readiness`), and send yourself an email.

**With the install kit,** see [Updating](../deploy/compose/README.md#updating).

**With your own setup:**
- **Several servers of the API:** start one with the new version first, so the database is updated once, then the others.
- **Update the notification service before the API.** A newer API may send an email that an older notification service doesn't know yet, and it would go to the dead-letter queue.
- **Your own email templates** keep working within a major version. A new template, for a new email, is used built-in until you add yours.

## Going back

- **To an earlier patch of the same minor version:** run the older images.
- **To an earlier minor or major version:** restore the backup you took before the upgrade, then run the older images. A database updated by a newer version may not work with an older one.

## From 1.0.0 to 2.0.0

2.0.0 turns AuthCore into something any company can run. Some of that couldn't be done without breaking 1.0.0. See the [changelog](../CHANGELOG.md#200---2026-12-17) for everything that's new.

**It needs a new database.** 2.0.0's migrations start again from one `V1` for each database, so it doesn't start on a database made by 1.0.0: Flyway refuses it. There's no tool to move the data. Install 2.0.0 next to it, with a new database, and have users register again.

**Every user logs in again,** because the access tokens are signed differently.

**Settings:**

| Setting | In 2.0.0 |
|---|---|
| `PUBLIC_URL` | New, **required** in production: the API's public address, and the tokens' issuer. |
| `JWT_SIGNING_KEYS` | New, **required** in production: the RSA keys that sign the access tokens. See [Signing keys](../backend/README.md#signing-keys). |
| `CORS_ALLOWED_ORIGINS` | Now **required** in production: the web app's origin. |
| `JWT_SECRET_KEY` | Still required, but no longer signs the access tokens. |
| `JWT_ISSUER` | Defaults to `PUBLIC_URL`, not `authcore`. |
| `auth.jwt.*` lifetimes | Now `auth.lifetimes.*`, written like `15m` or `7d`: see [Lifetimes](configuration.md#lifetimes). |
| `DB_TYPE`, `DB_SSL_MODE`, `DB_URL` | New: PostgreSQL, TLS to the database, a whole JDBC URL. |
| `APP_NAME`, `LOGO_URL`, `EMAIL_LOGO_PATH`, `TEMPLATES_PATH` | New: your brand. See [Customising AuthCore](customising.md). |
| `CAPTCHA_SITE_KEY`, `CAPTCHA_SECRET_KEY`, `CAPTCHA_ENABLED` | New: a CAPTCHA on registration. |

**For your apps:**
- **Users have a new id.** The token's `sub` is now a UUID, also the `id` in `GET /api/v1/users/me`. Link your data to it, not to the old number.
- **The admin API's `{id}`** is that UUID too.
- **`GET /api/v1/auth/providers` is gone:** use `GET /api/v1/auth/settings`, whose `google` field says the same.
- **Your APIs check tokens with AuthCore's public keys** now, not a shared secret: see [Checking AuthCore tokens in your API](checking-tokens.md).
- **Registration takes `captchaToken`** when the CAPTCHA is on.
