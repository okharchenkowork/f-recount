# Changelog

## v0.4.0-beta.7 — 2026-12-29

Native scrolling and intentional refresh beta.

- Restored native elastic scrolling at both page boundaries and retained the existing gradient.
- Refresh requires a separate downward gesture starting at the resting top of the Balance page; scrolling from below the top never triggers refresh.
- Preserved the smooth transition to the loading position, animated dots, success indicator and button-triggered refresh.
- No changes to calculation, bank integration, or Google Drive synchronization.

Validation: 38 automated tests, plus synthetic browser checks at 320, 390 and 800 px for uncancelled ordinary edge gestures and intentional refresh. Native iOS elasticity requires a physical-device check. No user data or credentials included.

Rollback snapshot: [v0.4.0-beta.6](https://github.com/okharchenkowork/f-recount/tree/release/v0.4.0-beta.6).

## v0.4.0-beta.6 — 2026-12-29

Stable scrolling and refresh beta.

- Added pull-to-refresh and button-triggered refresh with a three-dot loading indicator and a brief success confirmation.
- Pull-to-refresh works when a gesture begins below the top and continues sufficiently beyond the upper boundary.
- The page eases into its loading position before refresh begins, preserving layout and navigation.
- Disabled native and custom edge bounce for stable scrolling, retaining only the intentional refresh displacement.
- Kept the existing gradient, background colors, data synchronization, and financial behavior unchanged.

Validation: 38 automated tests and synthetic mobile browser checks at 320, 390 and 800 px. No real financial data or credentials included.

Previous release: [v0.4.0-beta.5](https://github.com/okharchenkowork/f-recount/releases/tag/v0.4.0-beta.5).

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
