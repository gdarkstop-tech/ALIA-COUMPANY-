#!/usr/bin/env bash
# Proves a running staging stack is safe and usable. Exit 0 only if every check passes.
#   ./verify.sh            real DNS and certificates
#   LOCAL=1 ./verify.sh    rehearsal on this machine (TLS_MODE=local_certs)
set -uo pipefail
cd "$(dirname "$0")" || exit 1; set -a; . ./staging.env; set +a
DC=(docker compose --env-file staging.env); D="$STAGING_DOMAIN"; P="${HTTPS_PORT:-443}"
C=(curl -s -m 20); [ -n "${LOCAL:-}" ] && C+=(-k --noproxy '*' --connect-to "::127.0.0.1:$P")
fail=0; check() { if [ "$2" = "$3" ]; then echo "✓ $1"; else echo "✗ $1 — expected $3, got $2"; fail=1; fi; }
code() { "${C[@]}" -o /dev/null -w '%{http_code}' "$@"; }
check "API ready over HTTPS" "$(code "https://api.$D/ready")" 200
check "status says staging data is synthetic" "$("${C[@]}" "https://api.$D/v1/system/status" | grep -c '"demoMode":true')" 1
check "development tools are off" "$(code "https://api.$D/dev/outbox")" 404
check "admin console is behind the gate" "$(code "https://admin.$D/login")" 401
check "mailbox is behind the gate" "$(code "https://mail.$D/")" 401
check "admin API is behind the gate too" "$(code "https://admin.$D/v1/admin/integrations")" 401
check "admin data needs a session" "$(code "https://api.$D/v1/admin/integrations")" 401
# 404 while Paymob is not configured; set PAYMOB_EXPECT=403 once the test keys are in place.
check "forged payment callback refused" "$(code -X POST -H 'content-type: application/json' -d '{"obj":{"id":1}}' "https://api.$D/v1/webhooks/paymob?hmac=00")" "${PAYMOB_EXPECT:-404}"
T="$(cat secrets/app_link_token)"
check "the test website is invisible without its link" "$(code "https://app.$D/")$(code "https://app.$D/go/wrong")$(code "https://app.$D/v1/system/status")" 404404404
check "the private link opens the test website" "$("${C[@]}" -L -c /dev/null -o /dev/null -w '%{http_code}' "https://app.$D/go/$T")" 200
check "search engines are told to stay away" "$("${C[@]}" -o /dev/null -D - "https://app.$D/go/$T" | grep -ci '^x-robots-tag: noindex')" 1
check "nobody can sign in as the demo administrator" "$(code -X POST -H 'content-type: application/json' -H "origin: https://admin.$D" -d "{\"email\":\"admin.demo@demo.ghayarly.test\",\"password\":\"$(cat secrets/demo_account_password)\"}" "https://api.$D/api/auth/sign-in/email")" 401
check "the public development password does not work" "$(code -X POST -H 'content-type: application/json' -H "origin: https://admin.$D" -d '{"email":"patient.demo@demo.ghayarly.test","password":"DressMyWound-Demo-2026"}' "https://api.$D/api/auth/sign-in/email")" 401
check "the staging demo password works" "$(code -X POST -H 'content-type: application/json' -H "origin: https://admin.$D" -d "{\"email\":\"patient.demo@demo.ghayarly.test\",\"password\":\"$(cat secrets/demo_account_password)\"}" "https://api.$D/api/auth/sign-in/email")" 200
check "PostgreSQL and Redis publish no port" "$(docker ps --filter label=com.docker.compose.project=dmw-staging --format '{{.Names}} {{.Ports}}' | grep -E 'postgres|redis' | grep -c -- '->')" 0
check "every service is running" "$("${DC[@]}" ps --status running --services | sort | tr '\n' ' ')" "admin api backup mailbox monitor postgres proxy redis web "
check "an encrypted backup exists" "$("${DC[@]}" exec -T backup sh -c 'head -c 21 "$(ls -1t /backups/dmw-*.dump.age | head -1)"' 2>/dev/null)" "age-encryption.org/v1"
[ "$fail" = 0 ] && echo "STAGING VERIFIED" || echo "STAGING NOT READY"; exit "$fail"
