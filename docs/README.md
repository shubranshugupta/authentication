# AuthCore's docs

Where to find what, by what you're doing.

## Trying it

- **[Quick start](../README.md#quick-start):** the API and the web app on your computer, with every email caught by Mailpit.

## Running it

- **[Installing on a server](../deploy/compose/README.md):** everything on one Linux server with Docker Compose, HTTPS and nightly backups. Also the day-to-day commands, updating, and restoring a backup.
- **[Every setting](configuration.md):** each setting of the three services, and which service it goes to.
- **[Customising AuthCore](customising.md):** your name, logo and emails; who can sign up; admins; lifetimes.
- **[Security model](security.md):** what AuthCore protects and how, the secrets you keep, and what you're responsible for.
- **[Versions and upgrades](upgrading.md):** what a version promises, how to upgrade, and from 1.0.0 to 2.0.0.
- **[Notification service runbook](../notification-service/RUNBOOK.md):** what to do when an email alert fires.
- **[Deployment](../deploy/README.md):** RabbitMQ's users and TLS, and the alert rules, for your own setup.

## Building on it

- **[Connecting your apps](connecting-apps.md):** your own web or mobile app on AuthCore's API.
- **[Checking AuthCore tokens in your API](checking-tokens.md):** your APIs accepting AuthCore's tokens, with examples for Spring Boot, Node, Python, Go and .NET.
- **[The API reference](../backend/README.md#api-reference),** and the same as an OpenAPI file: [`openapi.json`](openapi.json).
- **[Email templates](../notification-service/TEMPLATES.md):** replacing the built-in ones.

## Working on it

- **[Contributing](../CONTRIBUTING.md):** setting up, the tests, and pull requests.
- **The READMEs of the [backend](../backend/README.md), the [web app](../frontend/README.md) and the [notification service](../notification-service/README.md):** how each one works inside.
- **[Changelog](../CHANGELOG.md)**.
