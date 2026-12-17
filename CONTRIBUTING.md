# Contributing to AuthCore

Thanks for helping. This page says how to set up, what to check before a pull request, and the rules that keep AuthCore's parts in step.

## Before you start

- **A bug:** open an issue with the bug template: what you did, what happened, and what you expected.
- **A feature:** open an issue first, to agree on it before you write the code.
- **A vulnerability:** don't open an issue. Follow [SECURITY.md](SECURITY.md).

## Setting up

You need **Java 21** or newer (CI and the images use 25), **Node 24** and **Docker**. The [quick start](README.md#quick-start) runs the API, the notification service and the web app on your computer. Each part's README says more:
- [backend/README.md](backend/README.md);
- [notification-service/README.md](notification-service/README.md);
- [frontend/README.md](frontend/README.md).

## Checks

Run the checks of each part you changed. CI runs all of them on every pull request.

| Part | Checks |
|---|---|
| `backend/` | `./mvnw verify`, and `./mvnw verify -DDB_TYPE=postgresql` for a change near the database. Docker must be running. |
| `notification-service/` | `./mvnw verify` |
| `frontend/` | `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm test -- --run`. For a change to a page, also `npm run e2e`, with the backend running. |
| `examples/node-api/` | `npm test`, with the backend and Mailpit running |
| `deploy/` | [shellcheck](https://www.shellcheck.net) on the scripts, and `promtool test rules alerts_test.yml` in `deploy/prometheus/` for the alert rules |

## Rules that keep the parts in step

- **The database:** every schema change is a new migration, in both [`db/migration/mysql`](backend/src/main/resources/db/migration/mysql/) and [`db/migration/postgresql`](backend/src/main/resources/db/migration/postgresql/), with the same number and meaning. Never edit a migration that's already in a release. `SchemaParityTests` fails if the two databases end up different.
- **The API:** after a change, write [`docs/openapi.json`](docs/openapi.json) again with `./mvnw test -Dtest=ApiDocsTests -Dopenapi.write=true` in `backend/`, and commit it: a test fails while it differs from the API. Update the [API reference](backend/README.md#api-reference) too. Keep `/api/v1` compatible, as [Versions and upgrades](docs/upgrading.md#what-stays-stable) promises: add, don't change or remove.
- **The emails:** the API and the notification service share the message format. A change to it updates the samples in [`contracts/email/`](contracts/email/), which both services are tested against.
- **A new setting:** give it a default if you can, and add it to the service's README and [docs/configuration.md](docs/configuration.md). A setting production can't do without is checked at startup, so a missing one stops it with a clear message.
- **The web app:** every page works on a 360-pixel screen, in both themes, and from the keyboard alone. The accessibility tests check every page with axe.

## Pull requests

- **One topic per pull request,** split into commits that each make one logical change and pass the tests. Each commit message says what changed and why.
- **Add tests** for what you change, and say in the pull request how you tested it.
- **Update the docs** the change touches, and add a line to the changelog's **Unreleased** section for anything a user or operator would notice.
- **Never commit secrets:** the `env.properties` files and `.env.local` are git-ignored for that.

A maintainer reviews every pull request. Once it's approved and CI passes, it's merged.

## License

AuthCore is under the [MIT license](LICENSE). By contributing, you agree that your contribution is under it too.
