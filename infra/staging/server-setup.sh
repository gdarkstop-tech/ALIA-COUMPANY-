#!/usr/bin/env bash
# Staging server from zero to running, without anyone logging in. Holds no secrets.
# Uploaded to Hostinger as the post-install script (docs/operations/STAGING_DEPLOYMENT.md): it runs once
# on a new Ubuntu 24.04 server, closes it down, then retries every two minutes until the code can be
# read and DNS points here, and deploys. Afterwards it stays installed as `dmw-server`:
#   dmw-server status    where things stand, in plain words
#   dmw-server deploy    fetch the branch and deploy it again (data is kept)
#   dmw-server owner x@y make that account the only owner
#   dmw-server new-link  replace the link of the test website; the old one stops working
set -euo pipefail

REPO_HTTPS=https://github.com/gdarkstop-tech/ALIA-COUMPANY-.git
REPO_SSH=git@github.com:gdarkstop-tech/ALIA-COUMPANY-.git
BRANCH=claude/confident-babbage-ab865a
DOMAIN=staging.tetrasolusa.com
# Public half of the staging backup key. The private half is with the owner, never on the server.
BACKUP_RECIPIENT=age1vhn29cjd965gxkx6users0dvmkpwq3xznscywxp3zmytc4vvngmqjp9d3s
APP=/opt/dmw
STATE=/var/lib/dmw
KEY=/root/.ssh/dmw_deploy
ACCESS=/root/dmw-access.txt
LOG=/var/log/dmw-deploy.log
MAX_ATTEMPTS=3
# Rehearsals override the values above here.
[ -f /etc/dmw-server.conf ] && . /etc/dmw-server.conf

say() { mkdir -p "$STATE"; printf '%s  %s\n' "$(date -u '+%Y-%m-%d %H:%M UTC')" "$*" | tee "$STATE/status.txt"; }
apt_get() { apt-get -y -q -o DPkg::Lock::Timeout=600 "$@"; }

setup() {
  [ "$(id -u)" = 0 ] || { echo "Run as root." >&2; exit 1; }
  say "Preparing the server."
  export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
  for try in 1 2 3 4 5; do apt_get update && break; [ "$try" = 5 ] && exit 1; sleep 20; done
  apt_get install ca-certificates curl git openssh-client openssl ufw unattended-upgrades
  # The Docker template already has Docker; a plain Ubuntu gets the distribution's packages.
  command -v docker >/dev/null || apt_get install docker.io docker-compose-v2 docker-buildx
  systemctl enable --now docker

  # Room for image builds on a small server.
  if [ -z "$(swapon --noheadings 2>/dev/null)" ] && fallocate -l 4G /swapfile; then
    chmod 600 /swapfile
    if mkswap -q /swapfile && swapon /swapfile 2>/dev/null; then echo '/swapfile none swap sw 0 0' >> /etc/fstab
    else rm -f /swapfile; echo "No swap file on this disk; continuing without."; fi
  fi

  # Security updates daily, with a night-time restart when a kernel update needs one.
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
  printf 'Unattended-Upgrade::Automatic-Reboot "true";\nUnattended-Upgrade::Automatic-Reboot-Time "01:30";\n' > /etc/apt/apt.conf.d/52dmw

  # No password logins. Hostinger's Web Console signs in with a short-lived key, so it keeps working.
  install -d -m 755 /etc/ssh/sshd_config.d
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\nX11Forwarding no\n' > /etc/ssh/sshd_config.d/10-dmw.conf
  if command -v sshd >/dev/null; then
    mkdir -p /run/sshd
    if sshd -t; then systemctl try-reload-or-restart ssh || true; else rm -f /etc/ssh/sshd_config.d/10-dmw.conf; fi
  fi
  ufw default deny incoming; ufw default allow outgoing
  for port in 22 80 443; do ufw allow "$port/tcp"; done
  ufw --force enable

  [ -f "$0" ] || { echo "Save this script to a file and run it from there." >&2; exit 1; }
  install -m 755 "$0" /usr/local/sbin/dmw-server
  cat > /etc/systemd/system/dmw-deploy.service <<'UNIT'
[Unit]
Description=Deploy the Dress My Wound staging stack
Wants=network-online.target
After=network-online.target docker.service
[Service]
Type=oneshot
Environment=HOME=/root
ExecStart=/usr/local/sbin/dmw-server auto
TimeoutStartSec=90min
UNIT
  cat > /etc/systemd/system/dmw-deploy.timer <<'UNIT'
[Unit]
Description=Retry the staging deployment until it succeeds
[Timer]
OnActiveSec=5s
OnBootSec=1min
OnUnitInactiveSec=2min
[Install]
WantedBy=timers.target
UNIT
  # Whoever opens the console sees the state first.
  printf '[ "$(id -u)" = 0 ] && [ -t 1 ] && /usr/local/sbin/dmw-server status\n' > /etc/profile.d/dmw.sh
  say "Server ready. The first deployment starts by itself."
  systemctl daemon-reload
  systemctl enable --now dmw-deploy.timer
}

git_ready() {
  export GIT_TERMINAL_PROMPT=0
  REPO=$REPO_HTTPS
  git ls-remote --exit-code "$REPO" "refs/heads/$BRANCH" >/dev/null 2>&1 && return 0
  # Private repository: a key made on this server, which GitHub lets read this one repository only.
  install -d -m 700 /root/.ssh
  [ -s "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C 'dmw-staging-server (read only)' -f "$KEY"
  # GitHub's published host key, so the first connection cannot be intercepted.
  echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' > "$KEY.known_hosts"
  export GIT_SSH_COMMAND="ssh -i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$KEY.known_hosts"
  REPO=$REPO_SSH
  git ls-remote --exit-code "$REPO" "refs/heads/$BRANCH" >/dev/null 2>&1 && { rm -f "$STATE/deploy-key.pub"; return 0; }
  cp "$KEY.pub" "$STATE/deploy-key.pub"
  say "WAITING for access to the code. In GitHub open the repository > Settings > Deploy keys > Add deploy key, leave 'Allow write access' off and paste: $(cat "$KEY.pub")"
  return 1
}

dns_ready() {
  local ip name
  ip="$(ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p')"
  resolvectl flush-caches 2>/dev/null || true
  for name in api app admin mail; do
    if ! getent ahostsv4 "$name.$DOMAIN" | awk '{print $1}' | grep -qx "$ip"; then
      say "WAITING for DNS: $name.$DOMAIN must be an A record for $ip."
      return 1
    fi
  done
}

deploy_stack() {
  if [ -d "$APP/.git" ]; then
    git -C "$APP" remote set-url origin "$REPO"
    git -C "$APP" fetch -q --depth 1 origin "$BRANCH"
    git -C "$APP" checkout -q -B "$BRANCH" FETCH_HEAD
  else
    git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$APP"
  fi
  cd "$APP/infra/staging"
  [ -f staging.env ] || sed -e "s|^STAGING_DOMAIN=.*|STAGING_DOMAIN=$DOMAIN|" -e 's|^ACME_EMAIL=.*|ACME_EMAIL=|' \
    -e "s|^BACKUP_AGE_RECIPIENT=.*|BACKUP_AGE_RECIPIENT=$BACKUP_RECIPIENT|" staging.env.example > staging.env
  # Passwords go to a file only root can read, never to the log.
  ( umask 077; ./init-secrets.sh > "$ACCESS.new" )
  if [ ! -s "$ACCESS" ]; then
    { grep '^Gate' "$ACCESS.new" || echo "Gate password: shown once when it was created; not stored here."
      echo "Demo patients and clinicians: $(cat secrets/demo_account_password)"
      echo "Demo staff (not for testers): $(cat secrets/demo_staff_password)"; } | ( umask 077; cat > "$ACCESS" )
  fi
  rm -f "$ACCESS.new"
  ./deploy.sh
}

stack() { cd "$APP/infra/staging"; export RELEASE; RELEASE="$(git -C "$APP" rev-parse --short HEAD)"; }

# The link is made to be passed on, so unlike the passwords it is part of the status.
running() {
  say "RUNNING. Test website, only through this link: https://app.$DOMAIN/go/$(cat "$APP/infra/staging/secrets/app_link_token") - staff: https://admin.$DOMAIN and https://mail.$DOMAIN (passwords: cat $ACCESS) - version $(git -C "$APP" rev-parse --short HEAD)."
}

set_owner() {
  stack
  docker compose --env-file staging.env run --rm -T migrate node --import tsx src/ops/set-owner.ts "$1"
}

new_link() {
  stack
  rm -f secrets/app_link_token secrets/app_link.caddy
  ./init-secrets.sh > /dev/null
  docker compose --env-file staging.env up -d --wait --force-recreate --no-deps proxy
  running
}

deploy() {
  mkdir -p "$STATE"; exec 9> "$STATE/lock"
  flock -n 9 || { echo "A deployment is already running."; exit 0; }
  local tries rc=0; tries="$(cat "$STATE/attempts" 2>/dev/null || echo 0)"
  [ "$1" = auto ] || tries=0
  if ! git_ready || ! dns_ready; then [ "$1" = auto ] && exit 0; exit 1; fi
  tries=$((tries + 1)); echo "$tries" > "$STATE/attempts"
  say "DEPLOYING (attempt $tries of $MAX_ATTEMPTS). The first build takes a while."
  ( umask 077; : >> "$LOG" )
  # A subshell with its own `set -e`: a failing step stops the deployment, not this report.
  set +e; ( set -e; deploy_stack ) >> "$LOG" 2>&1; rc=$?; set -e
  tail -n 40 "$LOG" > "$STATE/last-log.txt"
  if [ "$rc" = 0 ]; then
    rm -f "$STATE/attempts"
    systemctl disable --now dmw-deploy.timer 2>/dev/null || true
    running
  elif [ "$1" = auto ] && [ "$tries" -lt "$MAX_ATTEMPTS" ]; then
    say "The deployment failed (attempt $tries of $MAX_ATTEMPTS) and will be tried again. Details: $LOG"
  else
    systemctl disable --now dmw-deploy.timer 2>/dev/null || true
    say "STOPPED: the deployment failed. Details: $LOG. After the fix run: dmw-server deploy"
    exit 1
  fi
}

case "${1:-setup}" in
  setup) setup ;;
  auto | deploy) deploy "$1" ;;
  owner) [ -n "${2:-}" ] || { echo "Usage: dmw-server owner <e-mail of your account>" >&2; exit 2; }; set_owner "$2" ;;
  new-link) new_link ;;
  status) cat "$STATE/status.txt" 2>/dev/null || echo "Nothing has run yet." ;;
  *) echo "Usage: dmw-server status | deploy | owner <e-mail> | new-link" >&2; exit 2 ;;
esac
