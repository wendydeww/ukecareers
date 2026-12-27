# Project Engineering Rules — UKECareers Operations Tracker

## Parent-First Component Rule

To prevent visual and behavioral drift across the site, **all new features and UI components MUST check for a modifiable parent component first and only build a new component if the pattern is genuinely unique.**

1. **Reuse or extend existing parents first** (see `.gemini/rules/shared-components.md` for the full registry):
   - Segmented controls → `segBar()`
   - Filter / toggle pill bars → `pillBar()`
   - Grouped action dropdowns → `addMenu()`
   - Modals, drawers, confirms, toasts → `openDialog()`, `ask()`, `form()`, `say()`
   - Task status updates → `applyTaskStatus()`
   - Avatars & assignees → `av(name, cls)`, `towner(t)`
   - Key-value detail rows → `kvRow(k, v)`, `vtab(kv)`
   - Short deadlines → `shortDue(t, fallback)`
   - Clipboard copy → `copyText(text, okMsg, failMsg)`
   - Collapsible page sections → `.sec` header above `.card` (wired by `secInit()`)
2. **Styling & spacing invariants**:
   - Use design tokens from `public/css/tokens.css` (`--space-*`, `--color-*`, `--text-*`, `--radius-*`) and `color-mix(in oklab, ...)` (never raw hex colors, `in srgb`, or off-grid pixel paddings/gaps).
   - Follow the shared outer/inner spacing rhythm (`.hd`/`.welcome`/`.ban`/`.sban`/`.hero` → `margin-bottom: var(--space-lg)`; `.card` → `padding: var(--space-md) var(--space-lg)` & `margin-bottom: var(--space-md)`; `dialog` → `padding: var(--space-lg)`; popovers → `padding: var(--space-2xs)` & `gap: var(--space-3xs)`).
   - Never use inline `style="margin-top:0"` or `style="margin-left:auto"` in JS — use CSS parents (`dialog h3`, `.card > h3:first-child`, `.frow > button:last-child`, `.dlg-h`, `.dlg-sub`, `.hd-sub`).
   - Any new flat `<button>` component must opt into the shared flat-button `:active` / `@media (hover: none)` reset parent in `public/css/theme.css`.
   - Never nest interactive elements (e.g., `<a>` inside `<button>`).
3. **Verification**:
   - Run `npm run format:check`, `npm run check` (enforces shared-parent build rules via `scripts/check.mjs`), and `npm test` before shipping.
