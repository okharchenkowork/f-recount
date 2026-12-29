# Changelog

## v0.4.0-beta.5 — 2026-12-29

Category planning and interaction beta.

- Refined the Balance layout, income breakdown, storage labels and incoming-payment states.
- Added optional fractional-money display (off by default) and prevented manual writes to bank-linked storage balances.
- Redesigned category summary cards and expandable category groups, with stable scroll-aware animations.
- Added plan comparison and editing: monthly versus overall plan, with green remaining allowance and orange over-allocation.
- Added category swipe actions: right to reveal expense-settlement confirmation, left to open the full editor; tap for quick expense entry.
- Reused the in-app numeric keypad for category and plan amounts, and adapted text dialogs to keyboard-driven viewport changes.
- Kept the lower navigation instant with a subtle active-button pulse; removed the standalone Statistics menu.

Validation: 38 automated synthetic tests; five responsive browser widths (320–800 px), including touch gestures and simulated native-keyboard viewport changes. The production deployment is Cloudflare-backed. Physical iPhone keyboard behavior still requires a device check. No real financial data or bank credentials are included.

Previous release: [v0.4.0-beta.4](https://github.com/okharchenkowork/f-recount/releases/tag/v0.4.0-beta.4).
