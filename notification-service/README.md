# AuthCore notification service

Sends the emails that AuthCore's auth service ([`../backend`](../backend/)) asks for. They arrive as messages on RabbitMQ; this service renders the template, sends it over SMTP, tries again when the mail server is down for a while, and puts messages that can't be sent in a dead-letter queue.

It has no API of its own: only health checks and metrics, on port 8082.

> **Status:** the auth service publishes all its emails here, by default (`NOTIFICATIONS_MODE=queue`, see the [backend README](../backend/README.md#emails-through-the-notification-service)). With `NOTIFICATIONS_MODE=local` it sends them itself instead.

## How a message is handled

```
auth service ──> exchange authcore.notifications ──"email"──> queue notifications.email ──> this service ──> SMTP
                                                                  ▲         │
                                       notifications.email.retry.<delay>ms   └──> notifications.email.dlq
```

1. **Check** the message: version, fields, and a template name that's only lowercase letters, digits and underscores. A broken message goes to the dead-letter queue.
2. **Skip repeats.** A message can arrive twice, so the ids of sent messages are kept in Redis for 7 days.
3. **Decrypt** the template's values, **render** the template, and **send** the email over SMTP.
4. **Remember** the id, then **acknowledge** the message. A message is only acknowledged once it has been sent, or moved to a retry or dead-letter queue, so none is lost if the service stops.

**Failures:**
- **Temporary** (the mail server or Redis is down, a timeout, a `4xx` reply): the message waits in a retry queue and comes back after 10 seconds, then 1 minute, then 10 minutes (`NOTIFICATION_RETRY_DELAYS`). After the last try, it goes to the dead-letter queue. Nothing waits on a thread meanwhile, so other emails keep going out.
- **Permanent** (a broken or unknown message, data that doesn't decrypt, an unknown template, a `5xx` reply for the address): the message goes straight to the dead-letter queue.

A dead letter keeps the original message, plus the headers `x-error` (why), `x-attempt` (how many tries) and `x-failed-at`. Look at them in RabbitMQ's web UI (http://localhost:15672 in development). To send one again, after fixing the cause, move it back to `notifications.email`.

**Logs and dead letters name the message's id and template, never its address or values.**

## The message (version 1)

The contract with the auth service. Publish to the exchange `authcore.notifications` with the routing key `email`, as a persistent message with `content-type: application/json`:

```json
{
  "version": 1,
  "id": "0b8f5c1e-3a5e-4a59-9a0e-6f3c2d1b7a44",
  "createdAt": "2026-12-13T10:15:30Z",
  "type": "email",
  "to": "jane@example.com",
  "subject": "Verify Email",
  "template": "verify_registration_email",
  "data": "AQ…"
}
```

| Field | |
|---|---|
| `version` | `1`. Any other version goes to the dead-letter queue. |
| `id` | A UUID, unique per email. Set it as the RabbitMQ `messageId` too. A repeat of the same id is sent only once. |
| `to` | One address, with no name, spaces or line breaks. |
| `subject` | No line breaks, at most 200 characters. |
| `template` | One of the templates below. |
| `data` | The template's values, encrypted as explained below. |

**Encrypting `data`.** The values are a JSON object of strings, which may be null:
- **The key:** `HMAC-SHA256(key = base64-decoded NOTIFICATION_PAYLOAD_KEY, message = "notification-payload")`, used for AES-256-GCM.
- **The nonce:** 12 random bytes. **The tag:** 128 bits.
- **The associated data:** `"notification:" + id`, in UTF-8, so `data` copied onto another message doesn't decrypt.
- **The result:** `data = base64(0x01 ‖ nonce ‖ ciphertext with its tag)`.

`PayloadCipher` does exactly this.

### Templates

One sample per template, with every value it uses, is in [`../contracts/email/`](../contracts/email/). The tests render every sample, and fail if a template uses a value its sample doesn't have.

| Template | Subject (from the auth service) | Values |
|---|---|---|
| `verify_registration_email` | Verify Email | `firstName`, `lastName`, `token` (a link), `validFor`, `frontendUrl` |
| `password_reset_email` | Password Reset | `firstName`, `lastName`, `token` (8 digits), `validFor`, `frontendUrl` |
| `delete_account_email` | Delete Account | the same |
| `change_email_email` | Confirm your new AuthCore email | the same |
| `email_changed_email` | Your AuthCore email was changed | the same (with `token` a link), plus `newEmail`, `when`, `ip`, `device` |
| `security_alert_email` | depends on the alert | `firstName`, `lastName`, `heading`, `message`, `advice`, `when`, `ip`, `device`, `frontendUrl` |

## Running it

You need Java 21 and Docker. From this folder:

```bash
./mvnw spring-boot:run
```

It expects RabbitMQ on `localhost:5672` (`guest`/`guest`), Redis on `localhost:6379` (database 1), and Mailpit on `localhost:1025`, as the repository's `docker-compose.yml` starts them:

```bash
docker compose --env-file backend/env.properties up -d    # from the repository's root
```

With `--profile app`, compose builds and runs this service too, next to the API.

Health: http://localhost:8082/actuator/health. Metrics: http://localhost:8082/actuator/prometheus.

## Settings

| Setting | Default (dev) | |
|---|---|---|
| `NOTIFICATION_PAYLOAD_KEY` | a built-in key in dev (the same as the backend's dev default); none in prod, **required** | base64, exactly 32 bytes; the same as the auth service's |
| `RABBITMQ_HOST`, `RABBITMQ_PORT` | `localhost`, `5672`; in prod `5671`, with TLS | |
| `RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD` | `guest` | **required** in prod |
| `RABBITMQ_SSL_ENABLED` | `true` in prod | |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_DATABASE` | `localhost`, `6379`, `1` | Use a database other than the auth service's (0). |
| `REDIS_PASSWORD`, `REDIS_SSL_ENABLED` | none, `false` | the password is **required** in prod |
| `MAIL_HOST`, `MAIL_PORT` | Mailpit: `localhost`, `1025`; in prod port `587` | **required** in prod |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | `dev` | **required** in prod |
| `MAIL_FROM`, `MAIL_FROM_NAME` | `noreply@authcore.local`, `AuthCore` | `MAIL_FROM` is **required** in prod |
| `NOTIFICATION_RETRY_DELAYS` | `10s,1m,10m` | the wait before each new try |
| `MANAGEMENT_PORT` | `8082` | health checks and metrics; keep it inside your network |

In `prod` (`SPRING_PROFILES_ACTIVE=prod`, the Docker image's default), the app doesn't start if a required setting is missing, and names every missing one. Logs are JSON, and email needs TLS.

## Health and metrics

- **`/actuator/health/readiness`** needs RabbitMQ and Redis. SMTP isn't part of it: while the mail server is down, messages wait in the retry queues.
- **`notification_emails_total{template, outcome}`** counts each outcome:
  - `sent`;
  - `duplicate`: a repeat, skipped;
  - `retried`: moved to a retry queue;
  - `dead`: moved to the dead-letter queue. **Alert on any `dead`.**

## Tests

```bash
./mvnw verify
```

Docker must be running: the tests start RabbitMQ, Redis and Mailpit with Testcontainers.
- **Unit tests:** the encryption, the message checks, sorting SMTP failures, and the required settings.
- **Contract tests:** every sample in `contracts/email` renders.
- **End-to-end tests** through the real broker into Mailpit's inbox:
  - a sent email, with its sender and inline logo;
  - a repeat skipped;
  - a mail server down for a moment, then sent;
  - one that stays down, ending in the dead-letter queue after 4 tries;
  - an address refused for good;
  - an unknown version or template;
  - data copied from another message;
  - and that logs never show the address or the values.

## Docker

```bash
docker build -t authcore-notification .
```

Runs the `prod` profile as a non-root user.
