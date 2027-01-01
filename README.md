# F.Recount

[Единый стандарт анимаций панелей (MOTION.md)](MOTION.md) — параметры, формулы, iPhone 12 и контрольные проверки.
Personal finance Mini App — experimental v0.4 beta.

- Source: https://github.com/okharchenkowork/f-recount
- Live application: https://f-recount.okharchenkowork.workers.dev/

## Architecture
- GitHub: versioned source code.
- Cloudflare Worker: static frontend and Google OAuth authorization, private D1 credential storage.
- Google Drive: each user’s own private app-data files (drive.appdata scope); no central finance ledger.
- Telegram: fullscreen Mini App entry point; signed launch data is verified server-side.

## Development
The `cloudflare-auth` branch is the production deployment source. The previous GitHub Pages version is historical; use the live Cloudflare URL above. Build with `npm run build` and deploy with Wrangler. The financial calculation module (`finance.js`) is separate from auth and UI.

## Security
OAuth client secrets and encryption keys belong only in protected runtime settings, never source, browser storage, logs, or repository files. Authorization is limited to app-specific Drive files. Do not enter real financial records before end-to-end validation, including restore and conflict recovery.


## Monobank personal integration (v0.4)
The client calls only the official personal client-info endpoint directly, never through the Worker. A separate private Drive appData file stores the personal bank credential as requested (no extra app-level encryption). Do not put actual tokens in fixtures, source, logs or the ledger. Google access and application deployment security remain essential. The account chooser lists UAH black/white cards and UAH jars with balances above 1 UAH. Up to five sources can be linked to each storage; duplicate cross-storage selections require acknowledgement because they are counted twice. Existing bound jars remain refreshable even when their balance drops to 1 UAH or below. A missing source keeps the previous storage total rather than substituting a partial sum. Credit-limit accounts require user verification of own funds before automatic updates. Local rate limiting is supplemented by the bank response; a cached response does not advance the refresh time. Real Telegram and cross-device testing require an owner-provided token entered privately in the app. A beta.2 code rollback can preserve new mapping fields in a budget snapshot, but cannot refresh multi-source bindings; avoid editing bank bindings or disconnecting the bank in beta.2 until returning to beta.3.

## Daily backups
The Worker schedules one connected Google account per minute starting at 03:00 Europe/Kyiv (UTC cron checks the two possible hours; the IANA timezone handles seasonal changes). It deduplicates Telegram/browser grants for a Google account using a small D1 job table created automatically; failed jobs retry during the nightly window. Google Drive copies the latest unconflicted snapshot synchronized by 03:00 internally into a separate, private app-data file. It verifies the copied checksum and retains the five latest successful dates (not the last five individual sync revisions). Never delete original sync revisions or bank credentials. An offline unsynced edit is not in a nightly cloud backup. Restore in Ещё → Подключения → Резервные копии validates the selected copy, syncs and preserves the current version first, and writes a new revision to the normal sync graph. No additional Google scope or service is necessary. Physical cloud cron and Google Drive copies cannot be proved by local fixtures alone; verify the first scheduled run using a connected test account.

## Tests
Run npm test with Node.js 24 or later (includes synthetic finance, Drive, OAuth, and Monobank fixtures). No real account data is used.
