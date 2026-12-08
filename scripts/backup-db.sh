#!/usr/bin/env bash
# Dumps a Supabase database into one encrypted file.
#
#   BACKUP_DB_URL=postgresql://... BACKUP_PASSPHRASE=... scripts/backup-db.sh [output-dir]
#
# Writes <output-dir>/mysemester-<UTC time>.tar.gz.enc holding roles.sql, schema.sql and data.sql,
# the three files Supabase's own restore guide expects. Nothing readable is left on disk.
# Restoring is described in docs/backup-restore.md.
set -euo pipefail

: "${BACKUP_DB_URL:?BACKUP_DB_URL is not set}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set}"

out="${1:-backup}"
mkdir -p "$out"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

dump() {
  local file="$1"
  shift
  # The CLI prints its own notices on stdout; they are not part of the dump, which goes to --file.
  npx --no-install supabase db dump --remote="$BACKUP_DB_URL" --file "$work/$file" "$@" >/dev/null
  [ -s "$work/$file" ] || { echo "backup: $file came out empty" >&2; exit 1; }
}

dump roles.sql --role-only
dump schema.sql
# Only the two schemas that hold what students entered: the app's tables and the sign-in accounts
# they point at. The app keeps nothing in storage, and the platform's other schemas belong to it.
dump data.sql --data-only --use-copy --schema public,auth

# A dump that lost the tables the app lives on is not a backup. Fail here, loudly, and not on the
# day someone needs it.
for needle in 'CREATE TABLE IF NOT EXISTS "public"."profiles"' 'CREATE TABLE IF NOT EXISTS "public"."assignments"'; do
  grep -qF "$needle" "$work/schema.sql" || { echo "backup: schema.sql has no $needle" >&2; exit 1; }
done
for needle in 'COPY "auth"."users"' 'COPY "public"."profiles"'; do
  grep -qF "$needle" "$work/data.sql" || { echo "backup: data.sql has no $needle" >&2; exit 1; }
done

# openssl and not gpg: it is already on macOS and on the CI runner, so a restore needs no install.
# The digest and the round count are spelled out because the defaults differ between versions.
name="mysemester-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.enc"
tar -czf - -C "$work" roles.sql schema.sql data.sql |
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 -md sha256 -pass env:BACKUP_PASSPHRASE -out "$out/$name"

# Counts only: sizes say whether the backup looks like yesterday's, and nothing about anyone.
echo "backup: wrote $out/$name ($(wc -c <"$out/$name" | tr -d ' ') bytes; data.sql $(wc -l <"$work/data.sql" | tr -d ' ') lines)"
