# Deploying AuthCore's email path

What production needs besides the three images (`api`, `web`, `notification`): RabbitMQ set up for them, TLS to it, and alerts. Everything here was tried against a real RabbitMQ 4.

**To run everything on one server,** use [the install kit](compose/README.md) instead: it sets up RabbitMQ's users itself, and keeps RabbitMQ inside the server, so it needs no TLS. The alerts below still apply if you run Prometheus.

## RabbitMQ

**1. Plugins.** `rabbitmq/enabled_plugins` turns on the management UI, Prometheus metrics, and the shovel, which [the runbook](../notification-service/RUNBOOK.md#sending-dead-letters-again) uses to send dead letters again. Mount it at `/etc/rabbitmq/enabled_plugins`, or enable the same plugins on a managed broker.

**2. Users.** `rabbitmq/setup.sh` makes a virtual host of its own, `authcore`, and one user per service, each allowed only what it does:

| User | May | May not |
|---|---|---|
| `authcore-api` (the backend) | declare and publish to the exchange `authcore.notifications` | read any queue, create queues, publish anywhere else |
| `authcore-notification` | declare, bind and read its queues (`notifications.email*`); move messages through the default exchange | create other queues or exchanges |

```bash
API_PASSWORD=$(openssl rand -base64 24) NOTIFICATION_PASSWORD=$(openssl rand -base64 24) \
RABBITMQCTL="docker exec rabbitmq rabbitmqctl" ./rabbitmq/setup.sh
```

It's safe to run again, and it removes the default `guest` user unless `KEEP_GUEST=1`. Then set on each service:

```properties
RABBITMQ_VIRTUAL_HOST=authcore
RABBITMQ_USERNAME=authcore-api             # authcore-notification on the notification service
RABBITMQ_PASSWORD=...                      # its password from above
```

For the web UI and the runbook, add an administrator of your own (`rabbitmqctl add_user`, `set_user_tags … administrator`, `set_permissions -p authcore …`). Keep the UI (port 15672) inside your network.

## TLS

In `prod`, both services connect with TLS by default (`RABBITMQ_SSL_ENABLED=true`, port 5671) and check the broker's certificate and host name.

- **A managed broker** (Amazon MQ, CloudAMQP, …) has a certificate from a public CA: nothing more to set.
- **Your own broker, with a private CA:** give both services the CA, through Spring Boot's own settings:
  ```properties
  SPRING_SSL_BUNDLE_PEM_RABBITMQ_TRUSTSTORE_CERTIFICATE=file:/path/to/ca.pem
  SPRING_RABBITMQ_SSL_BUNDLE=rabbitmq
  ```
  Without it, they refuse to connect (`PKIX path building failed`) and don't become ready.

## Alerts

`prometheus/alerts.yml` has the alert rules, and `prometheus/alerts_test.yml` their tests (`promtool test rules alerts_test.yml`, run by CI). Scrape both services' management ports, which must stay inside your network:

```yaml
scrape_configs:
  - job_name: authcore-api
    metrics_path: /actuator/prometheus
    static_configs: [{ targets: ["api:8081"] }]
  - job_name: authcore-notification
    metrics_path: /actuator/prometheus
    static_configs: [{ targets: ["notification:8082"] }]
```

| Alert | Fires when | Severity |
|---|---|---|
| AuthCoreEmailsStuckInOutbox | the outbox's oldest email has waited over 5 minutes, for 5 minutes | critical |
| AuthCoreOutboxPublishFailing | publishing to RabbitMQ has failed for 10 minutes | warning |
| NotificationEmailDeadLettered | any email went to the dead-letter queue | critical |
| NotificationEmailsRetrying | emails have been retried for 10 minutes | warning |
| NotificationServiceDown | the notification service is down or not scraped, for 2 minutes | critical |

Each alert links to its section in [the runbook](../notification-service/RUNBOOK.md).
