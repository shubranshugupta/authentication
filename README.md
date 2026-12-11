# AuthCore

[![CI](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml/badge.svg)](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

AuthCore is a stand-alone authentication service: sign-up with email verification, login with JWTs and refresh cookies, sessions per device, two-factor authentication, sign-in with Google, password reset, email change, rate limits, security emails and an admin API. It comes with a web app that covers all of it, admin pages included.

| Folder | What's in it |
|---|---|
| [`backend/`](backend/) | The REST API: Spring Boot 4, Java 21, MySQL, Redis. [Its README](backend/README.md) covers setup, configuration and the whole API. |
| [`frontend/`](frontend/) | The web app: React 19, TypeScript, Vite, Tailwind CSS and shadcn/ui. [Its README](frontend/README.md) covers its pages, scripts and tests. |

## Quick start

You need Java 21, Node 24 and Docker.

Start the backend:

```bash
git clone https://github.com/shubranshugupta/authentication.git
cd authentication/backend
cp env.properties.example env.properties   # then fill in JWT_SECRET_KEY and TOTP_ENCRYPTION_KEY
docker compose --env-file env.properties up -d
./mvnw spring-boot:run
```

The API runs at http://localhost:8080, with interactive docs at http://localhost:8080/swagger-ui.html. See the [backend README](backend/README.md#quick-start) for each step and your first requests.

Then, in a second terminal, start the web app:

```bash
cd authentication/frontend
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000 and create an account. The verification email, like every email in development, lands in Mailpit at http://localhost:8025.

## Tests

| What | Where | Command |
|---|---|---|
| Backend unit and integration tests | `backend/` | `./mvnw verify` |
| Web app unit tests, against a fake backend | `frontend/` | `npm test -- --run` |
| End-to-end tests, the web app against the real backend | `frontend/` | `npm run e2e` |

CI runs all three on every pull request and every push to `main`. The end-to-end tests need the backend and its Docker services running: see the [frontend README](frontend/README.md#end-to-end-tests).

## License

MIT. See [LICENSE](LICENSE).
