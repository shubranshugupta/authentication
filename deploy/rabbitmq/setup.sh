#!/bin/sh
# Sets up a RabbitMQ for AuthCore's emails: a virtual host of its own, and one user per
# service, each allowed only what it does. Safe to run again (it updates passwords and
# permissions). Run it once per broker, before starting the services.
#
#   API_PASSWORD=... NOTIFICATION_PASSWORD=... ./setup.sh
#
# Settings (environment variables):
#   API_PASSWORD, NOTIFICATION_PASSWORD   required: one strong password each
#                                         (e.g. openssl rand -base64 24)
#   VHOST                                 default "authcore"
#   RABBITMQCTL                           how to run rabbitmqctl; default "rabbitmqctl".
#                                         For a container: RABBITMQCTL="docker exec rabbitmq rabbitmqctl"
#   KEEP_GUEST=1                          keep the default "guest" user (only for development;
#                                         RabbitMQ only lets it log in from the broker itself)
#
# Then set, for the backend:              and for the notification service:
#   RABBITMQ_VIRTUAL_HOST=authcore          RABBITMQ_VIRTUAL_HOST=authcore
#   RABBITMQ_USERNAME=authcore-api          RABBITMQ_USERNAME=authcore-notification
#   RABBITMQ_PASSWORD=$API_PASSWORD         RABBITMQ_PASSWORD=$NOTIFICATION_PASSWORD
set -eu

: "${API_PASSWORD:?set API_PASSWORD}"
: "${NOTIFICATION_PASSWORD:?set NOTIFICATION_PASSWORD}"
VHOST="${VHOST:-authcore}"
RABBITMQCTL="${RABBITMQCTL:-rabbitmqctl}"

ctl() {
    # shellcheck disable=SC2086 # RABBITMQCTL may be a command with arguments
    $RABBITMQCTL -q "$@"
}

user() {
    if ctl list_users | awk '{print $1}' | grep -qx "$1"; then
        ctl change_password "$1" "$2"
    else
        ctl add_user "$1" "$2"
    fi
}

ctl list_vhosts | grep -qx "$VHOST" || ctl add_vhost "$VHOST"

# The backend (auth service): declares the exchange and publishes to it. Nothing else: it can't
# read or create queues, so it can't take or see the emails.
user authcore-api "$API_PASSWORD"
ctl set_permissions -p "$VHOST" authcore-api \
    '^authcore\.notifications$' \
    '^authcore\.notifications$' \
    '^$'

# The notification service: declares the exchange and its queues (notifications.email, its
# retry queues and its dead-letter queue), binds and reads them, and moves messages to its
# retry and dead-letter queues through the default exchange (amq.default).
user authcore-notification "$NOTIFICATION_PASSWORD"
ctl set_permissions -p "$VHOST" authcore-notification \
    '^(authcore\.notifications|notifications\.email.*)$' \
    '^(authcore\.notifications|notifications\.email.*|amq\.default)$' \
    '^(authcore\.notifications|notifications\.email.*)$'

if [ "${KEEP_GUEST:-}" != "1" ] && ctl list_users | awk '{print $1}' | grep -qx guest; then
    ctl delete_user guest
fi

echo "Virtual host $VHOST: users authcore-api and authcore-notification are ready."
