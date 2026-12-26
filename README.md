# F.Recount
Personal finance Mini App — experimental v0.3.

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
