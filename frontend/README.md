# AuthCore web app

The React app for the AuthCore backend in [`../backend`](../backend).

## Run it

```bash
cp .env.example .env.local   # VITE_API_URL=http://localhost:8080
npm install
npm run dev                  # http://localhost:3000
```

It must run on port 3000: the backend's emails link to `FRONTEND_URL`, which is
`http://localhost:3000` in development. `strictPort` makes Vite stop instead of moving to
another port.

## Pages

| Path                                         | Page                                                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `/login`, `/login/2fa`                       | Log in, then the code from an authenticator app or a recovery code if two-factor authentication is on |
| `/login/google`                              | Where Google sign-in returns                                                                          |
| `/register`, `/check-email`, `/verify-email` | Sign up and verify the email                                                                          |
| `/forgot-password`, `/reset-password`        | Reset a forgotten password with an emailed code                                                       |
| `/undo-email-change`                         | Undo an email change, from the link sent to the old address                                           |
| `/account`                                   | Profile                                                                                               |
| `/account/security`                          | Change or set the password, two-factor authentication, recovery codes                                 |
| `/account/sessions`                          | The devices that are logged in; log out of one or all                                                 |
| `/account/email`                             | Change the email                                                                                      |
| `/account/delete`                            | Delete the account                                                                                    |
| `/admin/users`, `/admin/users/:id`           | Admins only: the users, and locking, logging out, roles and 2FA for each                              |
| `/goodbye`                                   | After deleting the account                                                                            |

The access token is kept in memory only; the refresh token is an HttpOnly cookie the
backend sets. On load, and whenever the access token expires, the app asks the backend for a
new one, so a reload keeps you logged in. Logging out in one tab logs out every tab.

## Scripts

| Script                            | What it does                                  |
| --------------------------------- | --------------------------------------------- |
| `npm run dev`                     | Dev server on port 3000                       |
| `npm run build`                   | Typecheck, then build into `dist/`            |
| `npm run preview`                 | Serve the build on port 3000                  |
| `npm run lint`                    | oxlint                                        |
| `npm run format` / `format:check` | Prettier                                      |
| `npm run typecheck`               | `tsc -b`                                      |
| `npm test`                        | Vitest (`npm test -- --run` for a single run) |
| `npm run e2e`                     | Playwright, against the real backend          |

## Tests

The unit tests (`*.test.ts(x)`, next to the code) use Vitest and Testing Library against a
fake backend built with MSW, in `src/test/`. They need nothing running.

### End-to-end tests

The Playwright tests in `e2e/` drive Chromium through the built app against the real
backend, and read the verification links and codes from Mailpit's API:

- **auth**: register, verify the email, log in, reload, log out; a wrong password; reset a
  forgotten password.
- **two-factor**: turn it on, log in with the app's code and with a recovery code, turn it
  off. The test computes the app's codes from the setup key. It takes up to two minutes,
  because each code has to come from a new 30-second window.
- **accessibility**: [axe](https://github.com/dequelabs/axe-core) on every page, in the
  light and the dark theme, against WCAG 2.1 A and AA; the admin pages too, with
  `E2E_ADMIN_EMAIL`.
- **branding**: only in the branded run (`E2E_APP_NAME`). The company's name and logo in
  the app and the emails, a replaced email template, and the CAPTCHA.

Every test also fails if a page breaks the Content Security Policy (`e2e/fixtures.ts`).
Only the Docker image sends the policy, so this only catches something in a run against
the image (`E2E_APP_URL`), as CI's branded run is.

Start the backend and its services as in its [README](../backend/README.md#quick-start), then:

```bash
npx playwright install chromium   # once
npm run e2e
```

`npm run e2e` builds the app and serves it on port 3000, so stop `npm run dev` first.
These variables change what it talks to:

| Variable                            | Default                 | What it is                                                                                                                                                                                                                                  |
| ----------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E2E_API_URL`                       | `http://localhost:8080` | The backend                                                                                                                                                                                                                                 |
| `E2E_MAILPIT_URL`                   | `http://localhost:8025` | Mailpit's web UI and API                                                                                                                                                                                                                    |
| `E2E_ADMIN_EMAIL`                   | not set                 | An email in the backend's `AUTH_ADMIN_EMAILS`. Set it to check the admin pages too; they are skipped otherwise.                                                                                                                             |
| `E2E_APP_URL`                       | not set                 | An app already served there, e.g. the Docker image, instead of building and serving it.                                                                                                                                                     |
| `E2E_APP_NAME`, `E2E_CAPTCHA_TOKEN` | not set                 | For the branded run (`e2e/branding.e2e.ts`, skipped otherwise): the `APP_NAME` everything is set up with, and the token registering through the API sends while the CAPTCHA is on. CI runs it with the brand in [`e2e/brand/`](e2e/brand/). |

One run registers about 8 accounts. The backend allows 20 registrations an hour from one IP,
so a third run within the hour gets `429`. To reset the limits, clear the counters, which are all Redis holds:
`docker compose exec redis redis-cli flushdb` in `backend/`.

A failed test leaves a trace in `test-results/`: open it with
`npx playwright show-trace <path>/trace.zip`.

## Docker image

The `Dockerfile` builds the app and serves it with nginx, as a user without root:

```bash
docker build -t authcore-web .
docker run -p 3000:8080 -e API_URL=https://api.example.com authcore-web
```

| Setting           | What it is                                                                                                                                                                                                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_URL`         | **Required.** The API's public address, as the browser reaches it. Read when the container starts, so one image works with any API.                                                                                                                                               |
| `APP_NAME`        | Your app's name, in the header, the tab's title and the pages that name the app. `AuthCore` by default. The same as the backend's.                                                                                                                                                |
| `LOGO_URL`        | Your logo, next to the name and as the tab's icon: an `https://` address, or a path to a file you mount under `/usr/share/nginx/html` (e.g. `-v ./brand:/usr/share/nginx/html/brand:ro` and `LOGO_URL=/brand/logo.png`). A square image looks best. AuthCore's shield by default. |
| `CAPTCHA_ENABLED` | `true` when the backend has the [CAPTCHA](../backend/README.md#the-captcha-on-registration) on, so the Content Security Policy lets Cloudflare Turnstile load. `false` by default.                                                                                                |

The container doesn't start if `LOGO_URL` or `CAPTCHA_ENABLED` isn't valid, and its log says why.

- **Port 8080** inside the container. `/healthz` answers `ok` for health checks.
- **Every path** that isn't a file gets `index.html`, so links like `/verify-email` work on a full page load.
- **Caching:** the built files in `/assets` have a hash in their names and are cached for a year; `index.html` is checked on every visit, so a new version shows up at once.
- **Security headers** on every response: a Content Security Policy that allows scripts only from the app itself (and Turnstile, with `CAPTCHA_ENABLED=true`), images from it and the logo's server, and requests only to it and `API_URL`, plus `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy`. The inline theme script in `index.html` is allowed by its hash, worked out when the image is built.
- **No HTTPS here,** and so no `Strict-Transport-Security` header: put the container behind a proxy or load balancer that ends TLS, and set HSTS there.

The backend must accept the app's address: set its `FRONTEND_URL` and `CORS_ALLOWED_ORIGINS` to where this app is served. In production, both must use HTTPS. See the [backend README](../backend/README.md#configuration).

Serve the app and the API from **one domain**, e.g. `app.example.com` and `api.example.com`. To the browser the refresh cookie is then a first-party cookie, and the backend's default `AUTH_COOKIE_SAME_SITE=Strict` works. On two different domains the cookie needs `AUTH_COOKIE_SAME_SITE=None`, and it becomes a third-party cookie: Safari blocks those by default, so there a reload would log the user out.

To run the whole system from images (the API, the web app, the notification service, MySQL, Redis, RabbitMQ and Mailpit), use `docker-compose.yml` at the repository's root: see the [root README](../README.md#or-run-everything-in-docker). Released versions are on Docker Hub as `<user>/authcore:web-<version>`: see [Published images](../README.md#published-images).

How the settings get in: `index.html` loads `/config.js` before the app. In development that file is empty: the app uses `VITE_API_URL`, and AuthCore's name and logo (set `appName` and `logoUrl` in `public/config.js` to preview yours). In the image, a start script writes `/config.js` from `API_URL`, `APP_NAME` and `LOGO_URL` when the container starts.

The rest comes from the backend: `GET /api/v1/auth/settings` says whether Google sign-in and the CAPTCHA are on, and the lifetimes the pages mention ("the code works for 15 minutes").

## Accessibility

The pages are built to WCAG 2.1 AA in both themes: Lighthouse scores every public page 100
for accessibility, and the axe tests above guard the rest. Everything works from the
keyboard, with a "Skip to content" link, visible focus, and dialogs that keep focus inside
and give it back when they close. Animations stop under `prefers-reduced-motion`.

## Project structure

```
src/
├── app/          The router, providers, and the error and 404 pages
├── components/   Shared pieces: layout, form fields, dialogs; ui/ is shadcn/ui
├── features/     The pages: auth, account, sessions, admin
├── lib/          The API client, auth state, form rules (Zod), theme, formatting
└── test/         The fake backend and helpers for the unit tests
e2e/              The Playwright tests
```

## Stack

Vite, React 19, TypeScript (strict), React Router, TanStack Query, React Hook Form with
Zod, Tailwind CSS 4 and shadcn/ui (Radix). Tests: Vitest, Testing Library, MSW and
Playwright. Components in `src/components/ui` are generated
by shadcn/ui and are ours to change.
