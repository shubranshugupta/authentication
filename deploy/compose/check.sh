#!/bin/sh
# Checks an AuthCore install: the services, HTTPS, the email path, the backups and the disk.
#
#   ./check.sh
#
# Exits with 1 if something is wrong (FAIL); WARN is worth a look, but works. setup.sh runs
# it at the end. Run it after a change or an update, or daily from cron.
set -u
cd "$(dirname "$0")" || exit 1

failed=0
ok() { printf '  ok    %s\n' "$*"; }
warn() { printf '  WARN  %s\n' "$*"; }
bad() {
    printf '  FAIL  %s\n' "$*"
    failed=1
}

# env_get NAME: NAME's value in .env, without quotes.
env_get() {
    awk -v k="$1" 'index($0, k "=") == 1 {
        v = substr($0, length(k) + 2); gsub(/^'\''|'\''$/, "", v); gsub(/^"|"$/, "", v); print v; exit
    }' .env
}

[ -f .env ] || {
    echo "There's no .env here: run ./setup.sh first."
    exit 1
}
app=$(env_get APP_DOMAIN)
api=$(env_get API_DOMAIN)

echo "Services"
for service in caddy api notification web postgres redis rabbitmq backup; do
    status=$(docker compose ps --format '{{.State}} {{.Health}}' "$service" 2>/dev/null | head -n 1)
    state=${status%% *}
    health=${status#"$state"}
    health=${health# }
    case $state:$health in
        running:healthy | running:) ok "$service is running" ;;
        running:starting) warn "$service is still starting" ;;
        :*) bad "$service isn't running: docker compose up -d" ;;
        *) bad "$service is $state${health:+, $health}: docker compose logs $service" ;;
    esac
done

echo "HTTPS"
# code URL: the HTTP status, or 000 when there's no answer (DNS, a firewall, the certificate).
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$1"; }
hsts() { curl -s -I --max-time 10 "$1" | grep -qi '^strict-transport-security:'; }

status=$(code "https://$app/")
if [ "$status" = 200 ]; then ok "https://$app answers"; else bad "https://$app answers $status"; fi
status=$(code "https://$api/health")
if [ "$status" = 200 ]; then ok "https://$api/health answers: the API and its database are up"; else bad "https://$api/health answers $status"; fi
if curl -s --max-time 10 "https://$app/config.js" | grep -qF "https://$api"; then
    ok "the web app calls https://$api"
else
    bad "the web app doesn't call https://$api: see https://$app/config.js"
fi
for domain in "$app" "$api"; do
    if hsts "https://$domain/"; then ok "$domain tells browsers to use only HTTPS"; else bad "$domain sends no Strict-Transport-Security"; fi
done
redirect=$(curl -s -o /dev/null -w '%{redirect_url}' --max-time 10 "http://$app/")
case $redirect in
    https://*) ok "http://$app goes to HTTPS" ;;
    *) bad "http://$app doesn't go to HTTPS: is port 80 open?" ;;
esac
for domain in "$app" "$api"; do
    certificate=$(echo | openssl s_client -connect "$domain:443" -servername "$domain" 2>/dev/null)
    if ! printf '%s' "$certificate" | openssl x509 -noout 2>/dev/null; then
        bad "no certificate from $domain: docker compose logs caddy"
    elif printf '%s' "$certificate" | openssl x509 -noout -checkend 1209600 >/dev/null; then
        ok "$domain's certificate is good for over 14 days"
    else
        warn "$domain's certificate ends within 14 days, and Caddy hasn't renewed it: docker compose logs caddy"
    fi
done

echo "Email"
# The mail server, from where the emails leave: its greeting, "220 ...".
greeting=$(docker compose exec -T notification bash -c \
    'exec 3<>"/dev/tcp/$MAIL_HOST/$MAIL_PORT" && read -r -t 10 line <&3 && echo "$line"' 2>/dev/null | tr -d '\r')
case $greeting in
    220*) ok "the mail server answers: $greeting" ;;
    *) bad "the mail server $(env_get MAIL_HOST):$(env_get MAIL_PORT) doesn't answer from the notification service" ;;
esac
queues=$(docker compose exec -T rabbitmq rabbitmqctl -q list_queues -p authcore name messages 2>/dev/null)
if [ -z "$queues" ]; then
    bad "RabbitMQ's queues can't be read: docker compose logs rabbitmq"
else
    count() { echo "$queues" | awk -v q="$1" '$1 ~ q { n += $2 } END { print n + 0 }'; }
    dead=$(count '^notifications[.]email[.]dlq$')
    retrying=$(count '^notifications[.]email[.]retry[.]')
    waiting=$(count '^notifications[.]email$')
    if [ "$dead" -gt 0 ]; then
        bad "$dead email(s) couldn't be sent, in the dead-letter queue: see the notification service's RUNBOOK.md"
    else
        ok "no emails in the dead-letter queue"
    fi
    if [ "$retrying" -gt 0 ]; then warn "$retrying email(s) waiting to be tried again: docker compose logs notification"; fi
    if [ "$waiting" -gt 0 ]; then warn "$waiting email(s) waiting to be sent"; fi
fi
pending=$(docker compose exec -T postgres sh -c \
    'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from outbox_messages where published_at is null"' 2>/dev/null | tr -d '\r')
case $pending in
    0) ok "no emails waiting in the API's outbox" ;;
    '' | *[!0-9]*) warn "the API's outbox can't be read yet" ;;
    *) warn "$pending email(s) waiting in the API's outbox: if this stays, docker compose logs api" ;;
esac

echo "Backups"
# shellcheck disable=SC2012 # the names are ours: no spaces or line breaks
newest=$(ls -1t backups/auth-*.dump 2>/dev/null | head -n 1)
if [ -z "$newest" ]; then
    warn "no backup yet: the first is at $(env_get BACKUP_TIME) UTC, or now: docker compose exec backup backup now"
else
    hours=$((($(date +%s) - $(date -r "$newest" +%s)) / 3600))
    size=$(du -h "$newest" | cut -f1)
    if [ "$hours" -gt 26 ]; then
        bad "the newest backup is $hours hours old: $newest. docker compose logs backup"
    else
        ok "the newest backup is $hours hours old: $newest ($size)"
    fi
fi

echo "Disk"
seen=
for path in . "$(docker info -f '{{.DockerRootDir}}' 2>/dev/null)"; do
    disk=$(df -P "$path" 2>/dev/null | awk 'NR == 2 { print $1 }')
    used=$(df -P "$path" 2>/dev/null | awk 'NR == 2 { sub(/%/, "", $5); print $5 }')
    case " $seen " in *" $disk "*) continue ;; esac
    seen="$seen $disk"
    [ -n "$used" ] || continue
    if [ "$used" -ge 90 ]; then
        bad "the disk with $path is $used% full"
    elif [ "$used" -ge 80 ]; then
        warn "the disk with $path is $used% full"
    else
        ok "the disk with $path is $used% full"
    fi
done

echo
if [ $failed = 0 ]; then echo "All good."; else echo "Something is wrong: see FAIL above."; fi
exit $failed
