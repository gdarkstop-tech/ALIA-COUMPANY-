#!/usr/bin/env bash
# Encrypted PostgreSQL backups. The dump is piped straight into age: it never touches disk in clear,
# and only the holder of the offline private key can read it.
#   backup.sh once | loop | restore-check <private-key-file>
set -euo pipefail
export PGPASSWORD; PGPASSWORD="$(cat /run/secrets/db_superuser_password)"
DIR=/backups
backup() {
  [[ "${BACKUP_AGE_RECIPIENT:-}" == age1* ]] || { echo "BACKUP FAILED: set BACKUP_AGE_RECIPIENT (refusing to write an unencrypted backup)"; return 1; }
  local f; f="$DIR/dmw-$(date -u +%Y%m%dT%H%M%SZ).dump.age"
  if ! pg_dump -Fc | age -r "$BACKUP_AGE_RECIPIENT" -o "$f.part"; then rm -f "$f.part"; echo "BACKUP FAILED: pg_dump"; return 1; fi
  mv "$f.part" "$f"; (cd "$DIR" && sha256sum "$(basename "$f")" > "$f.sha256")
  if [ -n "${BACKUP_REMOTE:-}" ]; then rclone copy --no-traverse "$f" "$BACKUP_REMOTE" && rclone copy --no-traverse "$f.sha256" "$BACKUP_REMOTE" || { echo "BACKUP FAILED: off-site copy"; return 1; }; fi
  ls -1t "$DIR"/dmw-*.dump.age | tail -n "+$((${BACKUP_KEEP:-14} + 1))" | while read -r old; do rm -f "$old" "$old.sha256"; done
  date -u +%s > "$DIR/LAST_OK"
  echo "BACKUP OK $(basename "$f") $(stat -c %s "$f") bytes"
}
case "${1:-loop}" in
  once) backup ;;
  loop) while true; do backup || true; sleep "${BACKUP_INTERVAL:-86400}"; done ;;
  # Restores the newest backup into a scratch database, compares row counts, then drops it.
  restore-check)
    key="${2:?private key file}"; f="$(ls -1t "$DIR"/dmw-*.dump.age | head -1)"; db="restore_check_$(date +%s)"
    (cd "$DIR" && sha256sum -c "$(basename "$f").sha256")
    createdb -T template0 "$db"; trap 'dropdb --if-exists "$db"' EXIT
    age -d -i "$key" "$f" | pg_restore --exit-on-error -d "$db"
    q="select sum((xpath('/row/c/text()', query_to_xml(format('select count(*) c from %I.%I', schemaname, tablename), false, true, '')))[1]::text::bigint) || ' rows in ' || count(*) || ' tables' from pg_tables where schemaname in ('app','auth','meta')"
    echo "live:     $(psql -At -c "$q")"; echo "restored: $(psql -At -d "$db" -c "$q")" ;;
  *) echo "usage: backup.sh once|loop|restore-check <key>"; exit 2 ;;
esac
