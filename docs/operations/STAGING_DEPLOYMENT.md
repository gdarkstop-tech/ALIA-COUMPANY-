# Staging: hosting and deployment

**State on 2026-12-25: not deployed, nothing bought.** The owner chose **Hostinger KVM 2**; everything that
is free is ready and only the payment is missing (section 1). The kit in `infra/staging/` runs 9 services
and passes the 17 checks of `verify.sh`. `server-setup.sh` was rehearsed on a clean Ubuntu 24.04 machine
(a local container, not Hostinger): it hardened the server, waited for code access and DNS, deployed by
itself, survived a restart, an update and three failed attempts. Synthetic data only, always.

A free, smaller test link runs meanwhile: [TEST_LINK_HOSTING.md](TEST_LINK_HOSTING.md).

## 1. Go live after the payment

What the order needs, read from the Hostinger account on 2026-12-23 (prices exclude VAT):

| Item | Value |
|---|---|
| Plan | KVM 2, monthly (`hostingercom-vps-kvm2-usd-1m`): **$11.99 the first month, then $24.49 a month**, renews by itself. Yearly: $119.88, then $203.88 |
| Data centre | Paris (26); Düsseldorf (25) is the alternative |
| System | Ubuntu 24.04 with Docker (template 1121). Hostinger's Docker Manager needs this template |
| Hostname | `staging.tetrasolusa.com` |
| Post-install script | the content of `infra/staging/server-setup.sh`. It holds no secrets |
| Firewall `dmw-staging` | accept TCP 80 and TCP 443 from anywhere; everything else is dropped. No SSH port: Hostinger's Web Console connects from inside |
| DNS on `tetrasolusa.com` | four new **A** records to the server, TTL 300: `api.staging`, `app.staging`, `admin.staging`, `mail.staging`. Checked: the names are free, Hostinger accepts the format, no CAA record blocks certificates. Existing website and mail records stay untouched |

Firewall and script sections answer "403 Unauthorized" while the account has no server, so they are created
right after the payment. Steps, all possible from the connected Hostinger account:

1. Create the payment link for the plan above (`billing_orders_create-purchase-payment-link`; it charges
   nothing and expires after 7 days). **The owner opens it, checks the total with VAT, and pays.**
2. The server appears in state `initial`. Create the post-install script and the firewall with its two rules.
3. `vps_virtual-machines_setup` with the values above (weekly backups on), then activate the firewall.
4. Add the four DNS records with `dns_records_add` (it only adds).
5. If the GitHub repository is private: the server creates its own read-only key and shows it. The owner adds it
   under repository > Settings > Deploy keys, without write access. A public repository needs no key.
6. The server retries every two minutes and deploys by itself. The first image build took about five minutes
   on 4 cores; on 2 vCPU it was not measured and will take longer.
7. Owner: Hostinger > VPS > Web Console shows the state at sign-in, with **the link of the test website**. Send that
   link to whoever may try the product. `cat /root/dmw-access.txt` prints the gate and demo passwords: store them in the
   password manager.
8. Owner: become the only owner (section 4).
9. Install the beta app built for `https://api.staging.tetrasolusa.com` and run the
   [device test guide](../release/DEVICE_TEST_GUIDE.md).

The state can also be read without the console, by deploying this one-off project with `vps_docker_create` and
reading `vps_docker_logs`:

```yaml
services:
  status:
    image: alpine:3.22
    command: ['sh', '-c', 'cat /state/*.txt /state/*.pub 2>/dev/null; true']
    volumes: ['/var/lib/dmw:/state:ro']
    network_mode: none
```

**Backup key.** The public half is in `server-setup.sh`. The private half was generated once for staging and handed
to the owner as a file; no copy is on the server or in Git. It opens synthetic staging backups only.
**Production needs a new key made offline on the owner's own computer** (`age-keygen`).

**Undo:** delete the four DNS records, turn off auto-renewal of the plan in Hostinger.

## 2. Why this server

One x86 Linux server; the stack uses about 0.6 GB of memory, the rest is for building images. Alternatives
read in December 2026: OVHcloud VPS-2 from €7.21 a month (cheaper, separate account, manual setup), Hetzner CX33
€8.99 with IPv4 (often unavailable), DigitalOcean 8 GB $48, AWS or Azure from about €125. Hostinger was chosen
because the domain is there and the server can be set up from the connected account. If builds prove too slow, KVM 4
(4 vCPU / 16 GB) is $19.99, then $42.99.

Private photo storage is optional on staging: Cloudflare R2 (first 10 GB free) or Hetzner Object Storage. The off-site
backup copy can use the same.

**Privacy.** Staging holds invented people only, so its location is not a personal-data question —
provided nobody enters a real patient. Production is different: Egypt's data protection law (151/2020)
has executive regulations since November 2025, health data is sensitive data, and sending it abroad
needs a licence or permit from the Personal Data Protection Center. **Decide the production country with
your lawyer before choosing a production host.**

## 3. Any other Ubuntu 24.04 server

Point the DNS records at it, change `DOMAIN` and `BACKUP_RECIPIENT` at the top of `server-setup.sh` if needed, copy the file to
the server and run it as root. Password logins over SSH are switched off, so add your SSH key first.

| Command on the server | Does |
|---|---|
| `dmw-server status` | Says what it is waiting for, or that it is running |
| `dmw-server deploy` | Fetches the branch and deploys it again; migrates first, keeps data, passwords and the link |
| `dmw-server owner <e-mail>` | Makes that account the only owner (section 4) |
| `dmw-server new-link` | Replaces the link of the test website; the old link and everyone who used it are shut out |

Settings are in `/opt/dmw/infra/staging/staging.env`, the full log in `/var/log/dmw-deploy.log`.

| Address | Who | Protection |
|---|---|---|
| `https://app.staging.<domain>/go/<secret>` | Anyone you send the link to | Without the link: an empty 404 page, hidden from search engines. With it: open sign-up |
| `https://api.staging.<domain>` | Beta app, Paymob test callbacks | Public HTTPS; app login |
| `https://admin.staging.<domain>` | Staff | Gate password, then login, then two-step verification |
| `https://mail.staging.<domain>` | Testers | Gate password. All e-mail lands here; nothing is sent out |

Demo patients and clinicians (`patient.demo@demo.ghayarly.test`, `doctor.demo@…`, `nurse.demo@…`) use the password in
`secrets/demo_account_password`; demo staff such as `reviewer.demo@…` use `secrets/demo_staff_password`. `admin.demo@…` cannot
sign in: the only administrator is the owner. The development password from the repository is refused.

**Sign-up needs no e-mail confirmation on staging**, because test mail never leaves the server. Production refuses to
start that way ([ADR 0026](../adr/0026-link-only-test-site-and-single-owner.md)). Visitors must use invented details only.

## 4. Daily operation

Run these in `/opt/dmw/infra/staging`.

- **Become the only owner (once):**
  1. Open the link and create your own account.
  2. Open `https://mail.staging.<domain>` with the gate password and press the confirmation link in the message.
  3. In the app: Settings > Security, turn on two-step verification and keep the backup codes.
  4. On the server: `dmw-server owner <your e-mail>`, then sign in again. The console is at `https://admin.staging.<domain>`.

  The role moves; there are never two owners, and nothing in the app or the console can give it to somebody else.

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
