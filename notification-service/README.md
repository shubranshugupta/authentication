# AuthCore notification service

Sends the emails that AuthCore's auth service ([`../backend`](../backend/)) asks for. They arrive as messages on RabbitMQ; this service renders the template, sends it over SMTP, tries again when the mail server is down for a while, and puts messages that can't be sent in a dead-letter queue.

It has no API of its own: only health checks and metrics, on port 8082.

This is the only place AuthCore sends email from: the auth service publishes every email here (see the [backend README](../backend/README.md#emails)), and has no SMTP code of its own.

## How a message is handled

```
auth service ──> exchange authcore.notifications ──"email"──> queue notifications.email ──> this service ──> SMTP
                                                                  ▲         │
                                       notifications.email.retry.<delay>ms   └──> notifications.email.dlq
```

1. **Check** the message: version, fields, and a template name that's only lowercase letters, digits and underscores. A broken message goes to the dead-letter queue.
2. **Skip repeats.** A message can arrive twice, so the ids of sent messages are kept in Redis for 7 days.
3. **Decrypt** the template's values, **render** the template, and **send** the email over SMTP: the HTML, with the logo inline, and a plain-text part written from it.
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

One sample per template, with every value it uses, is in [`../contracts/email/`](../contracts/email/). The tests render every sample, and fail if a template uses a value its sample doesn't have. Every template also gets `appName` (`APP_NAME`) and the logo, as `cid:logo`.

**Your own brand:** set `APP_NAME`, a logo (`EMAIL_LOGO_PATH`) and, if you like, your own templates (`TEMPLATES_PATH`). The built-in ones are used for any you don't replace. How, and what each template gets: [TEMPLATES.md](TEMPLATES.md).

| Template | Subject (from the auth service) | Values |
|---|---|---|
| `verify_registration_email` | Verify Email | `firstName`, `lastName`, `token` (a link), `validFor`, `frontendUrl` |
| `password_reset_email` | Password Reset | `firstName`, `lastName`, `token` (8 digits), `validFor`, `frontendUrl` |
| `delete_account_email` | Delete Account | the same |
| `change_email_email` | Confirm your new `APP_NAME` email | the same |
| `email_changed_email` | Your `APP_NAME` email was changed | the same (with `token` a link), plus `newEmail`, `when`, `ip`, `device` |
| `security_alert_email` | depends on the alert | `firstName`, `lastName`, `heading`, `message`, `advice`, `when`, `ip`, `device`, `frontendUrl` |

## Running it

You need Java 21 and Docker. From this folder:

```bash
./mvnw spring-boot:run
```

It expects RabbitMQ on `localhost:5672` (`guest`/`guest`), Redis on `localhost:6379` (database 1), and Mailpit on `localhost:1025`. Start just those, from the repository's root:

```bash
docker compose --env-file backend/env.properties up -d mysql redis mailpit rabbitmq
```

A plain `docker compose up -d` also builds and starts **this service** in a container, with the mail settings from that env file. Don't run both at once: they would share the queue, and split the emails between them.

Health: http://localhost:8082/actuator/health. Metrics: http://localhost:8082/actuator/prometheus.

## Sending real email

In development, every email goes to Mailpit (http://localhost:8025). To deliver real ones, point this service at an SMTP server with `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD` and `MAIL_FROM`:
- **Running it yourself** (`./mvnw spring-boot:run`): in `notification-service/env.properties`.
- **From `docker compose`:** in the env file you pass with `--env-file` (e.g. `backend/env.properties`). Without them, compose sends to Mailpit.

Then restart it.

**Gmail** is the easiest for development and small projects:

1. Turn on 2-Step Verification for the Google account, then create an [App Password](https://support.google.com/accounts/answer/185833) (Google Account → Security → App passwords). Your normal password won't work.
2. Set:
   ```properties
   MAIL_HOST=smtp.gmail.com
   MAIL_PORT=587
   MAIL_USERNAME=you@gmail.com
   MAIL_PASSWORD=<the 16-letter App Password, without spaces>
   MAIL_FROM=you@gmail.com
   ```
3. Gmail sends to any address, up to about 500 emails a day.

For test accounts, use aliases of your own address: `you+test1@gmail.com` and `you+test2@gmail.com` are different accounts to AuthCore, but they all arrive in your inbox. This avoids emailing strangers and bounces from made-up addresses.

**Amazon SES**, for real volume, also works over SMTP:

1. In the SES console, verify a sender: an address, or better, your own domain with the **DKIM**, **SPF** and **DMARC** records SES shows.
2. New SES accounts are in a **sandbox** that only sends to verified addresses. Request production access to email anyone.
3. Create **SMTP credentials** (SES → SMTP settings). They're not your AWS access keys.
4. Set `MAIL_HOST=email-smtp.<region>.amazonaws.com`, `MAIL_PORT=587`, the SMTP credentials as `MAIL_USERNAME` and `MAIL_PASSWORD`, and `MAIL_FROM` to the verified address.

In prod, mail must use TLS (STARTTLS on port 587).

## Settings

| Setting | Default (dev) | |
|---|---|---|
| `NOTIFICATION_PAYLOAD_KEY` | a built-in key in dev (the same as the backend's dev default); none in prod, **required** | base64, exactly 32 bytes; the same as the auth service's |
| `RABBITMQ_HOST`, `RABBITMQ_PORT` | `localhost`, `5672`; in prod `5671`, with TLS | |
| `RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD` | `guest` | **required** in prod: `authcore-notification`, from `deploy/rabbitmq/setup.sh` |
| `RABBITMQ_VIRTUAL_HOST` | `/` | `authcore` in production (`deploy/rabbitmq/setup.sh`) |
| `RABBITMQ_SSL_ENABLED` | `true` in prod | |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_DATABASE` | `localhost`, `6379`, `1` | Use a database other than the auth service's (0). A managed Redis in cluster mode has only database 0: set `0` there; the keys can't collide (`notification:sent:…` here, `rate-limit:…` in the auth service). |
| `REDIS_PASSWORD`, `REDIS_SSL_ENABLED` | none, `false` | the password is **required** in prod |
| `MAIL_HOST`, `MAIL_PORT` | Mailpit: `localhost`, `1025`; in prod port `587` | **required** in prod |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | `dev` | **required** in prod |
| `MAIL_FROM`, `MAIL_FROM_NAME` | `noreply@authcore.local`, `APP_NAME` | `MAIL_FROM` is **required** in prod |
| `APP_NAME` | `AuthCore` | your app's name in the emails; the same as the auth service's ([TEMPLATES.md](TEMPLATES.md)) |
| `EMAIL_LOGO_PATH` | AuthCore's logo | a PNG or JPEG file, at most 1 MB, shown at the top of every email |
| `TEMPLATES_PATH` | none: the built-in templates | a folder of templates that replace the built-in ones of the same name |
| `NOTIFICATION_RETRY_DELAYS` | `10s,1m,10m` | the wait before each new try |
| `MANAGEMENT_PORT` | `8082` | health checks and metrics; keep it inside your network |

In `prod` (`SPRING_PROFILES_ACTIVE=prod`, the Docker image's default), the app doesn't start if a required setting is missing, and names every missing one. Logs are JSON, and email needs TLS. It doesn't start either if the logo or a template in `TEMPLATES_PATH` is wrong, and says what to fix.

## Health and metrics

- **`/actuator/health/readiness`** needs RabbitMQ and Redis. SMTP isn't part of it: while the mail server is down, messages wait in the retry queues. The Docker image's `HEALTHCHECK` asks it, so `docker ps` shows the service as `healthy`.
- **`notification_emails_total{template, outcome}`** counts each outcome:
  - `sent`;
  - `duplicate`: a repeat, skipped;
  - `retried`: moved to a retry queue;
  - `dead`: moved to the dead-letter queue. **Alert on any `dead`.**

## In production

- **RabbitMQ:** its own virtual host and a least-privilege user for each service, made by `deploy/rabbitmq/setup.sh`; TLS, including a private CA. See [deploy/README.md](../deploy/README.md).
- **Alerts:** `deploy/prometheus/alerts.yml`, tested in CI.
- **When one fires, or to send dead letters again:** [RUNBOOK.md](RUNBOOK.md).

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
  - a dead letter moved back to the queue, which gets all its tries again;
  - and that logs never show the address or the values.

## Docker

```bash
docker build -t authcore-notification .
```

Released images are on Docker Hub, as `<user>/authcore:notification-<version>` (the repository's `release.yml` publishes them for each version tag).

Runs the `prod` profile as a non-root user.
