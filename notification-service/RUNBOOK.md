# Runbook: AuthCore's emails

What to do when an email alert fires (`deploy/prometheus/alerts.yml`), and how to send dead letters again. For how the pieces fit together, see [README.md](README.md) and the [backend's "Emails" section](../backend/README.md#emails).

**The path of every email:**

```
backend ─► outbox_messages ─► relay ─► RabbitMQ: authcore.notifications ─► notifications.email ─► notification service ─► SMTP
                                                                               │   ▲
                                              notifications.email.retry.*ms  ◄─┘   │  (10 s, 1 min, 10 min)
                                              notifications.email.dlq        ◄─────┘  (after the last try, or at once if permanent)
```

**Where to look:**

| What | Where |
|---|---|
| The outbox | the backend's database: `select id, created_at, attempts from outbox_messages where published_at is null order by created_at;` |
| The queues | RabbitMQ's web UI → **Queues** (vhost `authcore` in production). In development: http://localhost:15672, `guest` / `guest` |
| The backend's metrics | `:8081/actuator/prometheus`: `authcore_outbox_*` |
| The service's metrics | `:8082/actuator/prometheus`: `notification_emails_total{template, outcome}` |
| Logs | both services log each email's message id and template, never its address or values. Search by the message id. |

Never paste an email's decrypted values (codes, links) into a ticket or chat: they let anyone into that account.

---

## Alerts

### AuthCoreEmailsStuckInOutbox

**Emails have waited in the outbox for more than 5 minutes.** No email is lost, but none goes out: users wait for codes.

The backend can't hand them to RabbitMQ. Check, in order:

1. **Is RabbitMQ up?** Look at its web UI, or `rabbitmq-diagnostics ping`. If not, bring it back: the backlog goes out within seconds, by itself.
2. **Does the backend's login work?** The backend's log shows `RabbitMQ can't take messages (...)`. An `ACCESS_REFUSED` means the user, password or virtual host is wrong. Check `RABBITMQ_USERNAME`, `RABBITMQ_PASSWORD` and `RABBITMQ_VIRTUAL_HOST` against `deploy/rabbitmq/setup.sh`.
3. **Does the queue exist?** If `notifications.email` is missing from **Queues**, the notification service has never started against this RabbitMQ, so the messages have nowhere to go and come back. Start the notification service: it declares its queues at startup.

Also: `authcore_outbox_pending` shows how many are waiting. The backend logs an error once emails have waited over an hour.

### AuthCoreOutboxPublishFailing

**The relay has failed to publish for 10 minutes.** Same causes as above. Usually it fires together with AuthCoreEmailsStuckInOutbox; alone, it means some publishes fail and others succeed (RabbitMQ flapping, or a full disk or memory alarm: look at the **Overview** page in RabbitMQ's web UI).

### NotificationEmailDeadLettered

**An email couldn't be sent and went to the dead-letter queue.** Someone didn't get their code or link. The `template` label says which kind.

1. **Find out why:** in RabbitMQ's web UI → **Queues** → `notifications.email.dlq` → **Get messages**, with *Ack mode*: **Nack message requeue true**, which only shows them and leaves them in the queue. The header `x-error` gives the reason:

   | `x-error` | Meaning | Do |
   |---|---|---|
   | `still failing after 4 tries: …` | the mail server was unreachable or refused, for about 11 minutes | fix the mail server (see NotificationEmailsRetrying), then [send them again](#sending-dead-letters-again) |
   | `the mail server refused it for good` | a `5xx` answer, usually an address that doesn't exist | nothing to resend; the address is wrong |
   | `data doesn't decrypt with this key for this message` | the two services have different `NOTIFICATION_PAYLOAD_KEY`s | make them the same, restart, then send them again |
   | `unknown version …`, `unknown template …`, `missing or broken …` | the backend sent something this service doesn't know, e.g. after deploying only one of them | deploy matching versions, then send them again |

2. **The user can also help themselves:** every code and link can be requested again after a minute ("resend", "forgot password"). For an expired code, that's the only way: resending a dead letter sends the old, possibly expired, code.

### NotificationEmailsRetrying

**Emails have been retried for 10 minutes: the mail server is down, slow, or refusing.** They aren't lost yet. After about 11 minutes, each goes to the dead-letter queue (NotificationEmailDeadLettered).

The service logs `Email … failed (MailSendException); try N in …`. Check the mail provider's status page, the login (`MAIL_USERNAME`, `MAIL_PASSWORD`; Gmail needs an App Password), and the sending quota (Gmail: about 500 a day). Once it's fixed, waiting emails go out at their next try, and any that reached the dead-letter queue need [sending again](#sending-dead-letters-again).

### NotificationServiceDown

**The notification service is down, or Prometheus can't reach it.** No email is sent. They wait in `notifications.email`, so nothing is lost.

Check its container or process and its log. It won't start if a required setting is missing (the log names them), and it isn't ready without RabbitMQ or Redis (`/actuator/health/readiness`). Once it runs, the waiting emails go out.

---

## Sending dead letters again

Fix the cause first, or they come straight back. Then move them from `notifications.email.dlq` back to `notifications.email`. The service gives each moved message all its tries again (it recognizes them by their `x-error` header), and still skips any that was already sent.

**From RabbitMQ's web UI** (needs the shovel plugins, enabled by `deploy/rabbitmq/enabled_plugins`):

1. **Queues** → `notifications.email.dlq` → **Move messages**.
2. Destination queue: `notifications.email`. Click **Move messages**.
3. `notification_emails_total{outcome="sent"}` rises, and the dead-letter queue empties.

**From the command line**, the same through the management API (as an administrator; vhost `authcore`):

```bash
curl -u admin:PASSWORD -X PUT -H 'content-type: application/json' \
  http://RABBITMQ:15672/api/parameters/shovel/authcore/requeue-dead-letters \
  -d '{"value": {"src-protocol": "amqp091", "src-uri": "amqp:///authcore", "src-queue": "notifications.email.dlq",
                 "dest-protocol": "amqp091", "dest-uri": "amqp:///authcore", "dest-queue": "notifications.email",
                 "src-delete-after": "queue-length"}}'
```

The shovel moves the messages that are there now, then removes itself. In development, use `amqp://` for both URIs (vhost `/`) and `guest`/`guest`.

To **throw a dead letter away** instead (e.g. a refused address): **Get messages** with *Ack mode*: **Automatic ack**.

---

## Changing `NOTIFICATION_PAYLOAD_KEY`

Every email in the backend's outbox and in RabbitMQ's queues was encrypted with the current key, and the notification service can only read it with that key. So change the key **only when nothing is in transit**:

1. **Stop new emails, but keep the backend running:** block requests to the API at your reverse proxy (or show a maintenance page). Emails are only made by requests, and the backend's relay must keep running to publish what's already in its outbox.
2. **Let everything drain:**
   - the backend's outbox must be empty: `authcore_outbox_pending` must reach **0**. Without Prometheus, read it from the backend's management port (`curl -s http://<backend>:8081/actuator/prometheus | grep '^authcore_outbox_pending'`), or ask the database: `select count(*) from outbox_messages where published_at is null;` must give `0`;
   - `notifications.email` and its retry queues (`notifications.email.retry.<delay>ms`) must be **empty**: RabbitMQ's web UI → **Queues**, or `rabbitmqctl list_queues name messages` on the RabbitMQ server;
   - resend or throw away whatever is in `notifications.email.dlq`.
3. **Set the new key on both services** (`openssl rand -base64 32`, the same value on both), and restart them. Keep a copy of the old key until step 4 is done, in case you need to go back.
4. **Let requests in again** at the proxy, and send yourself an email (a password reset, say) to check it arrives.

Any message encrypted with the old key that still turns up goes to the dead-letter queue with `x-error: data doesn't decrypt with this key for this message`. It can't be sent; the user can ask for a new code.
