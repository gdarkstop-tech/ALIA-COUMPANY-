# Connecting external services

For the owner and whoever runs the server. The same steps appear in the console under **Owner setup**.

**Rules**
- Put every value in the server's secret manager under the name shown, then restart the API. Never in
  the app, the console, chat, e-mail or Git.
- Use separate accounts or keys for staging and production. Staging takes **test** keys only.
- After restarting, open **Owner setup** and press **Test connection**. Only `Verified` means a real
  remote check passed with the current key.
- Then run the real tests in [LIVE_TESTING.md](LIVE_TESTING.md): one step per provider, with a results table.
- Provider menus change. If a path below does not match, follow the provider's own documentation.

| Service | Account needed | Where to get it | Settings |
|---|---|---|---|
| Anthropic Claude | Claude Console organisation with billing | API keys | `AI_ANTHROPIC_API_KEY` |
| OpenAI (text + voice) | API organisation with billing (not a ChatGPT plan) | API keys | `AI_OPENAI_API_KEY` |
| Google Gemini | Google Cloud project with billing (not the free tier) | Google AI Studio, API keys | `AI_GEMINI_API_KEY` |
| Qwen | Alibaba Cloud with Model Studio | API key and base URL of the same region | `AI_QWEN_API_KEY`, `AI_QWEN_BASE_URL` |
| Kimi | Moonshot AI platform with credit | API keys | `AI_KIMI_API_KEY` |
| Grok | xAI API team with credit | xAI console, API keys | `AI_GROK_API_KEY` |
| MedGemma | Company-run or approved GPU host; licence terms accepted | Your own server's HTTPS address and access key | `AI_MEDGEMMA_BASE_URL`, `AI_MEDGEMMA_API_KEY` |
| Paymob | Merchant account, test mode first | Dashboard settings; Payment Integrations | `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_HMAC_SECRET`, `PAYMOB_INTEGRATION_IDS`, `PAYMOB_API_KEY` |
| E-mail | Transactional mail service + company domain with SPF, DKIM, DMARC | The service's SMTP page | `EMAIL_SMTP_URL`, `EMAIL_FROM`, optional `EMAIL_SMTP_FALLBACK_URL` |
| SMS — Twilio | Paid account; sender approved for Egypt | Console: Account SID, Auth Token, sender | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` or `TWILIO_MESSAGING_SERVICE_SID`, `SMS_PROVIDERS=twilio` |
| SMS — Vonage | Paid account; sender approved for Egypt | Dashboard, API settings | `VONAGE_API_KEY`, `VONAGE_API_SECRET`, `VONAGE_FROM`, `VONAGE_WEBHOOK_TOKEN`, `SMS_PROVIDERS=vonage` |
| Private storage | S3-compatible account, private bucket ([policy files](../../infra/storage/README.md)) | Access key limited to that bucket | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `OBJECT_STORAGE_KEY`, `OBJECT_STORAGE_APPROVAL_REF`, optional `S3_SSE`, `S3_KMS_KEY_ID` |
| Apple StoreKit | Apple Developer organisation | App Store Connect; Apple PKI root certificates | `APPLE_IAP_BUNDLE_ID`, `APPLE_IAP_APP_APPLE_ID`, `APPLE_ROOT_CERTS_DIR` |
| Google Play Billing | Play Console organisation | Service account key; Pub/Sub push subscription | `GOOGLE_PLAY_PACKAGE_NAME`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_BASE64`, `GOOGLE_RTDN_AUDIENCE`, `GOOGLE_RTDN_SERVICE_ACCOUNT_EMAIL` |
| Push notifications | — | Not built in this version | — |

`OBJECT_STORAGE_KEY` encrypts every stored image before upload. Generate it once
(`openssl rand -base64 32`) and keep a safe offline copy: without it the images cannot be recovered.

**Company test recipients:** `OWNER_TEST_EMAILS=a@company.com,b@company.com` and
`OWNER_TEST_PHONES=+2010…`. Test messages go only to these. On staging nobody else can receive anything.

**Secret files:** where the host mounts secrets as files, set `NAME_FILE=/run/secrets/name` instead of `NAME`.
