#!/bin/sh
# Installs AuthCore on this server, or repairs an install: safe to run again.
#
#   ./setup.sh
#
# The first time, it asks for your domains, your mail server and your admins' emails, then
# writes .env with new passwords and keys, and secrets/signing-key.pem. Later runs keep
# both, and only start what isn't running, set up RabbitMQ's users again and check.
#
# Without a terminal, give the answers as environment variables instead: APP_DOMAIN,
# API_DOMAIN, ACME_EMAIL, APP_NAME, MAIL_HOST, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD,
# MAIL_FROM and AUTH_ADMIN_EMAILS.
set -eu
cd "$(dirname "$0")"
umask 077

fail() {
    printf 'setup: %s\n' "$*" >&2
    exit 1
}

command -v docker >/dev/null 2>&1 || fail "Docker isn't installed: https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || fail "Docker Compose isn't installed: the 'docker compose' command."
command -v openssl >/dev/null 2>&1 || fail "openssl isn't installed."
command -v curl >/dev/null 2>&1 || fail "curl isn't installed."

# ask NAME QUESTION [DEFAULT] [secret|optional]: NAME from the environment if it's set there,
# or else asked; DEFAULT when the answer is empty.
ask() {
    kind=${4-}
    if eval "[ -n \"\${$1+set}\" ]"; then
        eval "value=\$$1"
        [ -n "$value" ] || [ "$kind" = optional ] || fail "$1 is empty."
    elif [ -t 0 ]; then
        while :; do
            if [ -n "${3-}" ]; then printf '%s [%s]: ' "$2" "$3"; else printf '%s: ' "$2"; fi
            if [ "$kind" = secret ]; then
                stty -echo
                read -r value || true
                stty echo
                printf '\n'
            else
                read -r value || true
            fi
            [ -n "$value" ] || value=${3-}
            if [ -n "$value" ] || [ "$kind" = optional ]; then break; fi
        done
    elif [ -n "${3-}" ] || [ "$kind" = optional ]; then
        value=${3-}
    else
        fail "$1 isn't set, and there's no terminal to ask for it."
    fi
    case $value in
        *"'"* | *"
"*) fail "$1 can't contain a single quote or a line break." ;;
    esac
    eval "$1=\$value"
}

# set_env NAME VALUE: writes NAME='VALUE' into .env, in place of its line there.
set_env() {
    NAME=$1 VALUE=$2 awk '
        BEGIN { k = ENVIRON["NAME"]; v = ENVIRON["VALUE"] }
        index($0, k "=") == 1 { print k "='\''" v "'\''"; found = 1; next }
        { print }
        END { if (!found) print k "='\''" v "'\''" }
    ' .env >.env.new
    mv .env.new .env
}

# env_get NAME: NAME's value in .env, without quotes.
env_get() {
    awk -v k="$1" 'index($0, k "=") == 1 {
        v = substr($0, length(k) + 2); gsub(/^'\''|'\''$/, "", v); gsub(/^"|"$/, "", v); print v; exit
    }' .env
}

domain() {
    case $2 in
        *://* | */* | *" "* | "") fail "$1 is a domain name only, like app.example.com: $2" ;;
    esac
}

if [ -f .env ]; then
    echo "Using the settings in .env. To start again from the questions, move it away first."
else
    echo "AuthCore's settings. Both domains must already point to this server."
    ask APP_DOMAIN "The web app's domain, e.g. app.example.com"
    domain APP_DOMAIN "$APP_DOMAIN"
    ask API_DOMAIN "The API's domain, e.g. api.example.com"
    domain API_DOMAIN "$API_DOMAIN"
    [ "$APP_DOMAIN" != "$API_DOMAIN" ] || fail "The web app and the API need a domain each."
    ask ACME_EMAIL "Your email, for Let's Encrypt's notices about the certificates"
    ask APP_NAME "Your app's name" AuthCore
    echo "Your mail provider's SMTP server, which sends the emails (it must offer STARTTLS):"
    ask MAIL_HOST "  Host, e.g. smtp.example.com"
    ask MAIL_PORT "  Port" 587
    ask MAIL_USERNAME "  Username"
    ask MAIL_PASSWORD "  Password" "" secret
    ask MAIL_FROM "  The sender's address, e.g. noreply@example.com"
    ask AUTH_ADMIN_EMAILS "The admins' emails, separated by commas (they become admins when they sign up)" "" optional

    cp env.example .env
    for name in APP_DOMAIN API_DOMAIN ACME_EMAIL APP_NAME MAIL_HOST MAIL_PORT MAIL_USERNAME \
        MAIL_PASSWORD MAIL_FROM AUTH_ADMIN_EMAILS; do
        eval "set_env $name \"\$$name\""
    done
    if [ -n "${AUTHCORE_IMAGE:-}" ]; then
        set_env AUTHCORE_IMAGE "$AUTHCORE_IMAGE"
    fi
    for name in DB_PASSWORD REDIS_PASSWORD RABBITMQ_ADMIN_PASSWORD RABBITMQ_API_PASSWORD \
        RABBITMQ_NOTIFICATION_PASSWORD; do
        set_env "$name" "$(openssl rand -hex 24)"
    done
    set_env JWT_SECRET_KEY "$(openssl rand -base64 48 | tr -d '\n')"
    set_env TOTP_ENCRYPTION_KEY "$(openssl rand -base64 32)"
    set_env NOTIFICATION_PAYLOAD_KEY "$(openssl rand -base64 32)"
    set_env BACKUP_USER "$(id -u):$(id -g)"
    echo "Wrote .env. Keep a copy of it somewhere safe: without it, the backups can't be used."
fi
chmod 600 .env

mkdir -p secrets backups brand
chmod 700 secrets backups
# The web app and the notification service read your logo and templates as their own users.
chmod 755 brand
if [ ! -f secrets/signing-key.pem ]; then
    openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out secrets/signing-key.pem 2>/dev/null
    echo "Made secrets/signing-key.pem, the access tokens' signing key."
fi
# Readable inside the API's container, which runs as its own user. The folder isn't.
chmod 644 secrets/signing-key.pem

echo "Starting the database, Redis and RabbitMQ..."
docker compose up -d --wait --wait-timeout 300 postgres redis rabbitmq

echo "Setting up RabbitMQ's users..."
API_PASSWORD=$(env_get RABBITMQ_API_PASSWORD) \
    NOTIFICATION_PASSWORD=$(env_get RABBITMQ_NOTIFICATION_PASSWORD) \
    RABBITMQCTL="docker compose exec -T rabbitmq rabbitmqctl" \
    sh ../rabbitmq/setup.sh

# A name without a slash means images built here; a Docker Hub repository is pulled by "up".
image=${AUTHCORE_IMAGE:-$(env_get AUTHCORE_IMAGE)}
case "${image:-authcore}" in
    */*) ;;
    *)
        echo "Building AuthCore's images from this copy of the code (about 10 minutes the first time)..."
        docker compose build api notification web
        ;;
esac

echo "Starting AuthCore..."
docker compose up -d --wait --wait-timeout 300

# Caddy gets the certificates at its first start: give it a minute.
api=$(env_get API_DOMAIN)
i=0
until curl -fs -o /dev/null --max-time 5 "https://$api/health" || [ $i -ge 30 ]; do
    i=$((i + 1))
    sleep 2
done

echo
./check.sh || fail "The install isn't right yet: see above."
echo
echo "AuthCore is running at https://$(env_get APP_DOMAIN)"
echo "Sign up there with an admin's email: the verification email is also the first real one."
