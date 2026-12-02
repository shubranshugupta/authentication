# AuthCore

[![CI](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml/badge.svg)](https://github.com/shubranshugupta/authentication/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

AuthCore is a stand-alone authentication service: sign-up with email verification, login with JWTs and refresh cookies, sessions per device, two-factor authentication, sign-in with Google, password reset, email change, rate limits, security emails and an admin API.

| Folder | What's in it |
|---|---|
| [`backend/`](backend/) | The REST API: Spring Boot 4, Java 21, MySQL, Redis. [Its README](backend/README.md) covers setup, configuration and the whole API. |
| `frontend/` | The web app (planned). |

## Quick start

To run the backend, you need Java 21 and Docker:

```bash
git clone https://github.com/shubranshugupta/authentication.git
cd authentication/backend
cp env.properties.example env.properties   # then fill in JWT_SECRET_KEY and TOTP_ENCRYPTION_KEY
docker compose --env-file env.properties up -d
./mvnw spring-boot:run
```

The API runs at http://localhost:8080, with interactive docs at http://localhost:8080/swagger-ui.html. See the [backend README](backend/README.md#quick-start) for each step and your first requests.

## License

MIT. See [LICENSE](LICENSE).
