# Changelog

## v1.2.1 — 2027-01-01

- Ordinary categories with an entered zero overall plan automatically become temporary, including existing categories on reopening; a positive overall plan restores permanent status. Preserve existing spending, detailed records, and the dynamic-category formula. Unconfigured starter plans remain unset until edited.
- Suppressed the native tap flash on both temporary-category input rows.
- The income list now displays #Прочее instead of #без_тега for an empty tag, without modifying stored tags.
- Validation: 80 automated tests and synthetic mobile checks for temporary-category conversion, input focus and income labels.

Rollback snapshot: [v1.2.0](https://github.com/okharchenkowork/f-recount/releases/tag/v1.2.0).

## v1.2.0 — 2027-01-01

- Swipe a folder left to create a temporary, general-expense category with a name and monthly plan only. It participates in the monthly totals with a zero overall plan, is restricted in the category editor, becomes permanent when a positive overall plan is saved, and is removed from the selected month on manual monthly reset. Temporary categories do not carry into a new month.
- Swipe a category right to close the remaining monthly expense and swipe again to undo the closure, restoring the previous manual amount without modifying detailed records. The undo is invalidated if the recorded amount or monthly plan is subsequently changed.
- Compact folder-move arrow beside the edit icon in the category catalogue; corrected read-only temporary category metadata typography across all themes.
- Simplified savings filtering to ascending/descending alphabetical order and currency, with ascending as the default; no savings are hidden by name selection.
- Validation: 76 automated tests and synthetic mobile checks covering temporary category creation, keyboard switching, closing, undo, metadata, conversion, folder moves and savings sorting.

Rollback snapshot: [v1.1.0](https://github.com/okharchenkowork/f-recount/releases/tag/v1.1.0).

## v1.1.0 — 2027-01-01

Stable release of the current F.Recount interface and accounting functionality.

- Added manual monthly accounting reset, preserving plans and category structure, balances, savings, connections and previous months. Detailed expense entries are removed and income receipt marks are cleared only for the selected month; there is no automatic reset at month boundaries.
- Standardized connection status labels and added swipe-to-confirm protection for restoring dated backups.
- Centered the app in a phone-shaped portrait frame on desktop; mobile landscape displays a rotation notice.
- Reworked savings: header controls for adding, linking and refreshing; automatic currency groups, name/currency filters, swipe-to-delete, zero balance entries, and optional Monobank jar links matched by currency. Linked amounts update with the existing balance refresh and replacement is explicitly confirmed when amounts differ.
- Unified bottom-sheet entrance and exit motion using the approved short reference trajectory. Added fixed-center animated pager indicators and opacity-only content transitions for Balance/Savings and Income/Hashtags, with smooth scroll restoration.
- Presented free remainder as an automatic category and highlighted negative category totals and percentages in red.
- Added four currency-specific fractional-money display modes (none, all, primary, secondary), preserving exact stored amounts and older preferences. Updated the savings link icon and removed the rectangular focus outline from the cents dropdown.
- Updated the version label to V1.1.0 without a beta suffix.

Validation: 71 automated tests and synthetic mobile/desktop checks of the changed settings and workflows, with all three themes; no real financial data or credentials used. Physical-device inspection remains separate.

Rollback snapshot: [v1.0.0-beta.1](https://github.com/okharchenkowork/f-recount/releases/tag/v1.0.0-beta.1).

## v1.0.0-beta.1 — 2026-12-31

First 1.0 beta: a working application feature set available for continued testing and refinement. This is a pre-release, not the final stable 1.0.0.

- Unified category and folder title typography.
- Reordered the ordinary category editor: monthly plan, regular plan, remaining budget, aggregate expense and details; the monthly plan is initially focused.
- Added a comparison footer for each selected category group, showing the sum of monthly and regular assigned plans and the signed color-coded difference without double-counting folders.
- Dynamic categories show the monthly remainder in parentheses on the left, and the forecast end date (DD.MM) followed by the period norm on the right. Financial formulas remain unchanged.
- Streamlined income entry: removed the receipt checkbox from create/edit; new entries start unreceived, existing receipt state is preserved, and the receipt confirmation remains available separately. A left back arrow returns to the operation list.
- Retained the original purple, classic light and classic dark themes. Removed the experimental blue theme; profiles previously using it fall back to the original purple theme without changing their ledger.

Validation: 58 automated tests and synthetic mobile/desktop UI checks including theme fallback and income/category behavior; no real financial data or credentials used.

Rollback snapshot: [v0.4.0-beta.12](https://github.com/okharchenkowork/f-recount/releases/tag/v0.4.0-beta.12).

## v0.4.0-beta.12 — 2026-12-31

Appearance, Dynamic Budget Forecast & Income Editor beta.

- Added classic light and dark palettes alongside the original purple gradient, preserving layout and financial color semantics.
- Added a swipe-confirmed reset of financial data, retaining the Google account, Monobank token, backups and appearance preferences.
- Refined category editing: manually recorded amounts are read-only for detailed categories, individual details can be removed with confirmation, and remaining amounts are shown without a background panel.
- Dynamic categories show the available amount for the selected period, including accrued daily savings or overspending, and the baseline period norm below. Folder and group totals still use full monthly plans.
- Moved recipient management into Global settings below storage names, preserving linked historical income and preventing deletion of recipients in use.
- Added separate working-date reset, a visible non-current working date on Balance, autofocus and single-border input styling for storage names, and a focused custom numeric keypad for the buffer.
- Unified income creation and editing in animated full-width sheets: compact aligned fields, shared numeric and text keyboard, no horizontal overflow, preserved keyboard during selection, and per-entry deletion in the editor list.
- Simplified the category catalogue and metadata forms with top add buttons, back arrows, compact rows, a two-option type selector and an always-visible custom keyboard.

Validation: 58 automated tests; synthetic mobile and desktop browser checks at 320, 390 and 900 px covering financial reset safeguards, themes, recipient management, input geometry, income and category editing, period forecasts and month boundaries. No real financial data or credentials used. Physical iPhone verification remains separate.

Rollback snapshot: [v0.4.0-beta.11](https://github.com/okharchenkowork/f-recount/tree/release/v0.4.0-beta.11).

## v0.4.0-beta.11 — 2026-12-31

Neutral Starter Template & Balance Refinement beta.

- New profiles start with three editable income recipients, an empty operations list, and neutral necessary-expense categories grouped into household subscriptions, care and hygiene, and other essentials. Products start unconfigured; two miscellaneous categories support detailed expenses. Existing databases and their historical settings are preserved.
- Removed the right chevron from the difference badge on Balance and Categories, retaining its semantic colors and existing action.
- Preserved clean-device sync behavior for both new and legacy templates.

Validation: 51 automated tests and synthetic mobile (390 px) and desktop (900 px) browser checks, including recipient editing, existing ledger compatibility and both difference badges. No actual financial data or credentials used.

Rollback snapshot: [v0.4.0-beta.10](https://github.com/okharchenkowork/f-recount/releases/tag/v0.4.0-beta.10).

## v0.4.0-beta.10 — 2026-12-31

Category Editor & Expense Entry beta.

- Redesigned the full-screen category editor with Edit and Move tabs, independent ordering of categories and folders, and editable folder assignments. Ordinary categories support aggregate or detailed expenses; dynamic categories retain aggregate expenses only.
- Refined dynamic category planning: daily amount × people in one row, calculated monthly and overall budgets, optional supplemental amount, forecast date, and a live calculation above the keypad. Category percentages are displayed as whole numbers.
- Added cumulative addition to the custom numeric keypads, with a live sum preview on the confirmation button and exact stored minor units. Existing fractional amounts are preserved; new keypad entries use whole units.
- Unified expense entry into full-width bottom sheets with matching keyboard positions, a back arrow, smooth height transitions and closing animation, centered category totals, and a separator only above the detailed expense list.
- Matched amount and description fields in the detailed expense editor and eliminated double highlighting: selecting either field changes the active field and keyboard only after the committed click or tap.

Validation: 48 automated tests, plus synthetic mouse and touchscreen browser checks at 320, 390, 800 and 900 px, including category reordering, dynamic plans, keypad addition, expense creation and editing, panel transitions, and single-field highlighting. No actual financial data or credentials used.

Rollback snapshot: [v0.4.0-beta.9](https://github.com/okharchenkowork/f-recount/releases/tag/v0.4.0-beta.9).

## v0.4.0-beta.9 — 2026-12-30

Settings navigation and native-style text keyboard beta.

- Reorganized the More screen into Global, Appearance and Connections. Working date, currencies and storage names have independent global settings; fractional-money display is in Appearance. Dated Google Drive backups remain available at the bottom of Connections. Removed the redundant Finance and Settings menus; the category editor remains accessible from the category screen.
- Added an in-app Russian and English keyboard for text fields, with iPhone-style full-width proportions, a language globe, numeric and symbol layouts, Shift, delete, clipboard paste and cursor controls.
- Matched the keyboard height and key positions to the iPhone reference screenshot, widened the 123 key in place of emoji, and preserved the original Russian modifier widths with the English modifier colors.
- Added a visible blinking insertion caret and selection highlighting for touch inputs, without automatically invoking the system keyboard. An explicit system-input fallback remains available for clipboard restrictions. Numeric, date and other non-text controls retain their existing behavior.

Validation: 43 automated tests and synthetic touch-browser checks at 320, 390 and 800 px, including text editing, selection, language switching, paste, keyboard geometry and existing form saves. No actual financial data or credentials used.

Rollback snapshot: [v0.4.0-beta.8](https://github.com/okharchenkowork/f-recount/tree/release/v0.4.0-beta.8).

## v0.4.0-beta.8 — 2026-12-30

Unified Balance and nightly backup beta.

- Restored horizontal navigation between available and deferred funds, with equal summary geometry and identical Balance headings. Swipe left for deferred funds, right to return; removed the redundant settings entry and icon.
- Moved the buffer indicator under the main total, preserving its checkmark and color logic. Matched the currency button to the navigation palette and simplified USD display.
- Added nightly Google Drive backups of the latest unconflicted snapshot synchronized by 03:00 Europe/Kyiv. Copies are made within Google Drive; the five latest successful dates are kept. Old daily copies are deleted only after a verified backup, without deleting sync history or bank credentials.
- Added dated restore in Settings, preserving current data as a prior sync revision and never changing the Monobank token.

Validation: 43 automated tests; synthetic browser restoration through Settings and a confirmed new sync revision. No real financial data or credentials used. First scheduled production backup is pending its nightly run.

Rollback snapshot: [v0.4.0-beta.7](https://github.com/okharchenkowork/f-recount/tree/release/v0.4.0-beta.7).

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
