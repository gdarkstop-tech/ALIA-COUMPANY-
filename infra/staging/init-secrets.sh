#!/usr/bin/env bash
# Generates every internal staging secret once, on the server, into ./secrets (never overwrites).
# Prints the gate and demo passwords one time; store them in the company password manager.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p secrets && chmod 700 secrets
gen() { [ -s "secrets/$1" ] || printf '%s' "$(openssl rand -hex "${2:-32}")" > "secrets/$1"; }
for s in db_superuser_password db_owner_password db_app_password db_auth_password redis_password; do gen "$s" 24; done
gen better_auth_secret; gen media_link_secret; gen demo_account_password 12; gen demo_staff_password 12
db() { [ -s "secrets/database_url_$1" ] || printf 'postgres://ghayarly_%s:%s@postgres:5432/dmw_staging' "$1" "$(cat "secrets/db_$1_password")" > "secrets/database_url_$1"; }
db owner; db app; db auth
[ -s secrets/redis_url ] || printf 'redis://:%s@redis:6379' "$(cat secrets/redis_password)" > secrets/redis_url
if [ ! -s secrets/admin_gate.caddy ]; then
  gate="$(openssl rand -hex 12)"
  hash="$(printf '%s\n%s\n' "$gate" "$gate" | docker run --rm -i caddy:2.10-alpine caddy hash-password 2>/dev/null | tail -1)"
  case "$hash" in '$2'*) ;; *) echo "could not hash the gate password" >&2; exit 1 ;; esac
  printf 'basic_auth {\n\tstaging %s\n}\n' "$hash" > secrets/admin_gate.caddy
  echo "Gate for admin. and mail. addresses — user: staging   password: $gate"
fi
# The private link of the test website. Without it (or the cookie it sets) the site answers 404.
gen app_link_token 12
token="$(cat secrets/app_link_token)"
cat > secrets/app_link.caddy <<LINK
@link path /go/$token /go/$token/
handle @link {
	log_skip
	header Cache-Control no-store
	header +Set-Cookie "__Host-dmw_link=$token; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax"
	redir * / 302
}
@stranger not header Cookie *__Host-dmw_link=$token*
handle @stranger {
	respond 404
}
LINK
[ -e secrets/providers.env ] || printf '# Provider keys for staging (TEST keys only). Names: docs/operations/INTEGRATIONS_SETUP.md\n' > secrets/providers.env
[ -e secrets/backup.env ] || printf '# Off-site backup copy: RCLONE_CONFIG_OFFSITE_TYPE=s3, …\n' > secrets/backup.env
# Containers read these as non-root users; the directory itself stays closed to other server users.
chmod 644 secrets/*; chmod 600 secrets/providers.env secrets/backup.env
echo "Demo patients and clinicians: secrets/demo_account_password   demo staff: secrets/demo_staff_password"
