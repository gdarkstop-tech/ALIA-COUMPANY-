#!/usr/bin/env bash
# Checks the public HTTPS addresses, certificate, disk and backup age. Alerts once when a check
# changes state. If this whole server dies it cannot alert, so HEARTBEAT_URL should point to an
# outside service that raises the alarm when the pings stop.
set -uo pipefail
declare -A state
curlp() { curl -s -o /dev/null -m 10 -w '%{http_code}' --connect-to "$1:443:proxy:443" ${MONITOR_INSECURE:+-k} "https://$1$2"; }
report() { # name ok|fail detail
  local prev="${state[$1]:-ok}"; state[$1]="$2"
  [ "$prev" = "$2" ] && return
  jq -cn --arg c "$1" --arg s "$2" --arg d "$3" '{check:$c,state:$s,detail:$d}'
  [ -n "${ALERT_WEBHOOK_URL:-}" ] && jq -cn --arg t "[staging] $1: $2 — $3" '{text:$t}' | curl -s -m 10 -o /dev/null -H 'content-type: application/json' -d @- "$ALERT_WEBHOOK_URL"
}
sleep "${START_DELAY:-30}"
echo '{"monitor":"started"}'
while true; do
  c=$(curlp "api.$STAGING_DOMAIN" /ready); [ "$c" = 200 ] && report api ok "HTTP $c" || report api fail "HTTP $c"
  c=$(curlp "admin.$STAGING_DOMAIN" /login); [ "$c" = 401 ] && report admin ok "gate active" || report admin fail "expected the gate (401), got HTTP $c"
  c=$(curlp "app.$STAGING_DOMAIN" /); [ "$c" = 404 ] && report website ok "private link active" || report website fail "expected 404 without the link, got HTTP $c"
  end=$(echo | openssl s_client -connect proxy:443 -servername "api.$STAGING_DOMAIN" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  days=$(( ($(date -d "${end:-1970-01-01}" +%s 2>/dev/null || echo 0) - $(date +%s)) / 86400 ))
  if [ -n "${MONITOR_INSECURE:-}" ] || [ "$days" -ge 10 ]; then report certificate ok "$days days left"; else report certificate fail "$days days left"; fi
  used=$(df --output=pcent /backups | tail -1 | tr -dc 0-9); [ "$used" -lt 85 ] && report disk ok "$used%" || report disk fail "$used% used"
  age_h=$(( ($(date +%s) - $(cat /backups/LAST_OK 2>/dev/null || echo 0)) / 3600 )); [ "$age_h" -le 26 ] && report backup ok "$age_h h old" || report backup fail "no successful backup in the last 26 h"
  if [ -n "${HEARTBEAT_URL:-}" ] && [[ ! " ${state[*]} " =~ " fail " ]]; then curl -s -m 10 -o /dev/null "$HEARTBEAT_URL"; fi
  sleep "${INTERVAL:-60}"
done
