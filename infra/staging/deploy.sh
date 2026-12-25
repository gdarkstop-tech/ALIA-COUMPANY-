#!/usr/bin/env bash
# Build → migrate → (first time: synthetic data) → start → verify. Safe to run again for updates.
set -euo pipefail
cd "$(dirname "$0")"
[ -f staging.env ] || { echo "Copy staging.env.example to staging.env and fill it in."; exit 1; }
set -a; . ./staging.env; set +a
[[ "$STAGING_DOMAIN" != *example.com ]] || { echo "Set STAGING_DOMAIN."; exit 1; }
[[ "${BACKUP_AGE_RECIPIENT:-}" == age1* ]] || { echo "Set BACKUP_AGE_RECIPIENT (create the key on your own computer)."; exit 1; }
[ -s secrets/admin_gate.caddy ] || { echo "Run ./init-secrets.sh first."; exit 1; }
export RELEASE="${RELEASE:-$(git rev-parse --short HEAD 2>/dev/null || echo local)}"
DC=(docker compose --env-file staging.env)
[ -n "${SKIP_BUILD:-}" ] || "${DC[@]}" build
"${DC[@]}" up -d --wait postgres redis
"${DC[@]}" run --rm migrate
"${DC[@]}" run --rm seed
"${DC[@]}" up -d --wait --remove-orphans
"${DC[@]}" exec -T backup /ops/backup.sh once
echo "Waiting for HTTPS (certificates are issued on the first start)…"
C=(curl -s -o /dev/null -m 5); [ -n "${LOCAL:-}" ] && C+=(-k --noproxy '*' --connect-to "::127.0.0.1:${HTTPS_PORT:-443}")
for name in api app admin mail; do
  for _ in $(seq 60); do "${C[@]}" "https://$name.$STAGING_DOMAIN/" && break; sleep 5; done
done
./verify.sh
