# Staging: hosting choice and deployment

**State on 2026-12-23: not deployed.** No server exists yet; the owner already holds a usable domain
(section 2). The kit in
`infra/staging/` was built and run in full on a development machine with local certificates: 8
services, 13/13 checks of `verify.sh`, a tester journey (sign-up from the beta app → verification
mail → sign-in), an encrypted backup restored with identical row counts, and an alert on a stopped
API. Synthetic data only, always.

## 1. Hosting options

Need: one Linux server, x86, **4 vCPU / 8 GB RAM / 80 GB**. Running the stack takes about 0.6 GB; the
rest is for building the images on the server. Prices are from public price pages and trackers read in
December 2026, before VAT; confirm on the order page.

| Option | Server / month | Good | Limits |
|---|---|---|---|
| **OVHcloud VPS-2** (EU) — recommended | from €7.21 | Cheapest that was orderable; daily snapshot option | EU location; basic support |
| Hostinger KVM 2 (Paris / Düsseldorf), 2 vCPU / 8 GB / 100 GB | $11.99 first month, then $24.49 | Same account as the owner's domain, so server, DNS and first set-up can be run from the connected account | Dearer after the first month; 2 vCPU make image builds slower. KVM 4 (4 vCPU / 16 GB): $19.99, then $42.99 |
| Hetzner CX33 (Germany / Finland) | €8.49 + €0.50 IPv4 | Good price, EU, simple firewall | Shown "not available" on several dates in Nov–Dec 2026; the orderable CPX32 costs about €35.50 |
| DigitalOcean 4 vCPU / 8 GB (Frankfurt) | $48 | Easiest console, good docs | 5–6× the price |
| AWS / Azure equivalent (Frankfurt) | €125+ for the server alone | Most services, KMS, contracts for health workloads | Far more than staging needs; consider for production |
| Server in Egypt | ask local providers | Data stays in the country | Check backups, TLS, support and support hours yourself |

**Also:** no new domain is needed for staging. Private photo storage is optional on staging: Cloudflare R2
(first 10 GB free) or Hetzner Object Storage (€6.49 a month). Off-site backup copy can use the same.
**Expected total: €8–20 a month.** Managed platforms (separate database, Redis, containers) cost
several times more and add nothing for a private beta.

**Privacy.** Staging holds invented people only, so its location is not a personal-data question —
provided nobody enters a real patient. Production is different: Egypt's data protection law (151/2020)
has executive regulations since November 2025, health data is sensitive data, and sending it abroad
needs a licence or permit from the Personal Data Protection Center. **Decide the production country with
your lawyer before choosing a production host.**

## 2. What the owner does once (about 30 minutes)

1. Order the server (Ubuntu 24.04) and add your SSH key.
2. Choose the domain. The owner's `tetrasolusa.com` resolves and can be used: add three DNS **A**
   records to the server's IP: `api.staging`, `admin.staging`, `mail.staging`. The website and mail
   records of the domain stay untouched. `aliagroupco.com` cannot be used today: on 2026-12-23 the public
   .com registry answered that it does not exist, although the hosting account lists it as active.
3. On **your own computer**: `age-keygen -o dmw-staging-backup-key.txt`. Keep that file offline; you need
   only the line that starts with `age1…`. Without the file no backup can be read.

## 3. Deploy

```bash
# On the server, as a user with sudo
sudo apt-get update && sudo apt-get install -y git ufw unattended-upgrades docker.io docker-compose-v2 docker-buildx
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw --force enable
sudo usermod -aG docker "$USER" && newgrp docker

git clone https://github.com/gdarkstop-tech/ALIA-COUMPANY-.git dmw && cd dmw
git checkout claude/confident-babbage-ab865a
cd infra/staging
cp staging.env.example staging.env && nano staging.env   # STAGING_DOMAIN, ACME_EMAIL, BACKUP_AGE_RECIPIENT
./init-secrets.sh                                         # save the printed gate password
./deploy.sh                                               # ends with STAGING VERIFIED
```

The repository is private, so the clone needs a read-only deploy key or token. Run `deploy.sh` again to
update; it migrates first and keeps the data.

| Address | Who | Protection |
|---|---|---|
| `https://api.staging.<domain>` | Beta app, Paymob test callbacks | Public HTTPS; app login |
| `https://admin.staging.<domain>` | Staff | Gate password, then login, then two-step verification |
| `https://mail.staging.<domain>` | Testers | Gate password. All e-mail lands here; nothing is sent out |

Demo accounts (`patient.demo@demo.ghayarly.test`, `doctor.demo@…`, `nurse.demo@…`, `admin.demo@…`) use the
password in `secrets/demo_account_password`. The development password from the repository is refused.

Then build the beta app with `EXPO_PUBLIC_API_URL=https://api.staging.<domain>`
([device test guide](../release/DEVICE_TEST_GUIDE.md)).

## 4. Daily operation

- **Logs:** `docker compose --env-file staging.env logs -f api`. They hold no message bodies, codes or tokens.
- **Alerts:** set `ALERT_WEBHOOK_URL` (chat webhook) for a stopped API, open admin gate, expiring certificate,
  full disk, missing backup and unexpected API errors. Set `HEARTBEAT_URL` at an outside uptime service: if the
  whole server dies, it cannot report itself.
- **Backups:** daily, encrypted before they reach the disk, 14 kept. `BACKUP_REMOTE` adds an off-site copy.
  Monthly restore test, with the private key copied in only for the test:
  ```bash
  docker cp dmw-staging-backup-key.txt dmw-staging-backup-1:/tmp/key.txt
  docker compose --env-file staging.env exec backup /ops/backup.sh restore-check /tmp/key.txt
  docker compose --env-file staging.env exec -u root backup rm -f /tmp/key.txt
  ```
- **Provider keys (test keys only):** `secrets/providers.env`, then `docker compose --env-file staging.env up -d api`, then
  **Owner setup → Test connection**. Names: [INTEGRATIONS_SETUP.md](INTEGRATIONS_SETUP.md).
- **Paymob test callbacks:** `https://api.staging.<domain>/v1/webhooks/paymob`.
- **Remove everything:** `docker compose --env-file staging.env down -v` (deletes the staging data and backups).

## 5. Limits
One server: a failure means downtime until it is restored. No SMS without a provider account, so phone codes
are unavailable. The push channel is not built. Photo features need object storage and stay behind their flags.
