#!/bin/sh
# Replaces the database with a backup:
#
#   ./restore.sh backups/auth-2027-01-15T023000Z.dump
#
# It first takes a backup of the database as it is, so the restore can be undone. The API
# is stopped meanwhile. Everything after the backup is lost: accounts made since, password
# changes, and sessions (users log in again). RESTORE_CONFIRM=yes skips the question.
set -eu

fail() {
    printf 'restore: %s\n' "$*" >&2
    exit 1
}

[ $# -eq 1 ] || fail "usage: ./restore.sh backups/<file>.dump"
case $1 in
    /*) file=$1 ;;
    *) file=$PWD/$1 ;;
esac
[ -f "$file" ] || fail "no such file: $1"
cd "$(dirname "$0")"

if [ "${RESTORE_CONFIRM-}" != yes ]; then
    printf 'This replaces everything in the database with %s.\nType yes to go on: ' "$1"
    read -r answer || true
    [ "$answer" = yes ] || fail "nothing was changed."
fi

echo "A backup of the database as it is now, first:"
before=$(docker compose exec -T backup backup now before-restore) || fail "the backup failed: nothing was changed."
echo "$before"

echo "Stopping the API..."
docker compose stop api

restored=no
trap '[ $restored = yes ] || printf "restore: FAILED. The API is stopped. To go back, restore %s\n" "${before#backup: }" >&2' EXIT
echo "Restoring..."
docker compose exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' <"$file"
restored=yes

echo "Starting the API..."
docker compose up -d --wait --wait-timeout 300 api
echo "Restored $1."
