#!/bin/sh
# Runs in the backup container (compose.yml).
#   backup            dumps the database every day at BACKUP_TIME (UTC), keeping the
#                     newest BACKUP_KEEP dumps: the container's own command
#   backup now [tag]  dumps it once, now: docker compose exec backup backup now
# Each dump is one file, backups/auth-<date>T<time>Z.dump, for pg_restore (restore.sh).
set -eu
umask 077

dump() {
    name="auth-$(date -u +%Y-%m-%dT%H%M%SZ)${1:+-$1}.dump"
    pg_dump --format=custom --file="/backups/$name.part" || { rm -f "/backups/$name.part"; return 1; }
    mv "/backups/$name.part" "/backups/$name" || return 1
    # shellcheck disable=SC2012 # the names are ours: no spaces or line breaks
    ls -1t /backups/auth-*.dump | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm -f --
    echo "backup: backups/$name ($(du -h "/backups/$name" | cut -f1))"
}

if [ "${1-}" = now ]; then
    dump "${2-}"
    exit
fi

case $BACKUP_TIME in
    [01][0-9]:[0-5][0-9] | 2[0-3]:[0-5][0-9]) ;;
    *)
        echo "backup: BACKUP_TIME must be HH:MM, in UTC: $BACKUP_TIME" >&2
        exit 1
        ;;
esac
case $BACKUP_KEEP in
    '' | *[!0-9]* | 0)
        echo "backup: BACKUP_KEEP must be a number above 0: $BACKUP_KEEP" >&2
        exit 1
        ;;
esac

# Stop at once when Docker stops the container, not after its 10 seconds.
trap 'exit 0' TERM INT
hours=${BACKUP_TIME%:*}
minutes=${BACKUP_TIME#*:}
at=$((${hours#0} * 3600 + ${minutes#0} * 60))
echo "backup: every day at $BACKUP_TIME UTC, keeping the newest $BACKUP_KEEP"
while :; do
    now=$(date -u +%s)
    next=$((now - now % 86400 + at))
    [ "$next" -gt "$now" ] || next=$((next + 86400))
    sleep $((next - now)) &
    wait $!
    dump || echo "backup: FAILED: the database couldn't be dumped" >&2
done
