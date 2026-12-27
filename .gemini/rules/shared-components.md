# Shared Parent Component Rule (Mandatory)

Before implementing any new UI feature, control, dialog, filter, badge, card, or interaction helper in this repository:

1. **Check existing parent components first.** Inspect the shared parents below in `public/js/app.js` and `public/css/theme.css` (`tokens.css` / `base.css`).
2. **Extend or parameterize before creating.** If an existing parent is close to what you need, add an option/modifier to the shared parent rather than writing a parallel markup string, CSS class, or event handler.
3. **Only build a new component if it is genuinely unique.** If no parent fits, build it as a reusable parent helper/class, cover `:hover`, `:active`, `:focus-visible`, and `@media (hover: none)` states, use design tokens (`tokens.css` / `oklab`), and add it to the registry below.

## Authoritative Parent Registry

### JS UI & Behavior Parents (`public/js/app.js`)

- **Segmented controls**: `segBar(items, label)` — never hand-roll `<span class="seg">`
- **Filter / toggle pill bars**: `pillBar(items, opts)` — never hand-roll parallel `.pill-bar` rows
- **Dropdown "+ Add" menus**: `addMenu(label, items, cls)` — outside-click and `Escape` dismissal are wired globally
- **Modals / drawers / confirms / toasts**: `openDialog(html, opts)`, `ask(msg, fn)`, `form(...)`, `say(msg, tone)` — never duplicate `#dlg` boilerplate or raw `#dmsg` elements
- **Task status transitions**: `applyTaskStatus(t, nextStatus, opts)` — single source of truth for `setSt()`, QC link auto-pass on `Completed`, `save()`, `logIt()`, `say()`, and `render()`
- **Avatars & owners**: `av(name, cls)` and `towner(task)` — never string-replace `av()` output or hand-roll avatar stacks
- **Dates & deadlines**: `fdate(d)`, `sdate(d)`, `dlt(t)`, `shortDue(t, fallback)`
- **Key-value detail rows**: `kvRow(k, v)` and `vtab(kv)`
- **Empty states**: `emptyState(title, sub, opts)` — consistent empty-state layout with optional compact mode and CTA
- **Clipboard**: `copyText(text, okMsg, failMsg)` — never duplicate `navigator.clipboard.writeText` + fallback
- **Section headers & collapsing**: `<div class="sec"><span>Title <span class="sec-n">N</span></span><span class="row">…</span></div>` (automatically wired by `secInit()`)
- **Task / deliverable tables**: `trow()`, `ttable()`, `tfbar()`, `spTable()`

### CSS Token & Primitive Parents (`public/css/tokens.css`, `base.css`, `theme.css`)

- **Tokens**: Always use `--color-*`, `--space-*`, `--text-*`, `--radius-*`, `--ctl*`, `--z-*`, and `color-mix(in oklab, ...)`. Never introduce raw hex colors or `color-mix(in srgb, ...)`.
- **Flat interactive buttons**: Any non-card `<button>` must be added to the Shared UI Parent Primitives `:is(...):active` reset block in `theme.css` and the `@media (hover: none)` block so it never inherits bare `button` lift/press shadows.
- **Popovers**: Use `--color-cotton`, `1px solid var(--color-rule)`, `--radius-card`, `--cast-stock-lift`, `z-index: var(--z-sticky)`, `padding: var(--space-2xs)`, `gap: var(--space-3xs)`.
- **Count badges**: Use `--font-outlier`, `tabular-nums`, `--radius-pill`, `--color-board-type`.
- **Outer & inner spacing (strict `--space-*` tokens)**:
  - **Outer rhythm**: Page headers/banners/heroes (`.hd`, `.welcome`, `.ban`, `.sban`, `.hero`) use `margin-bottom: var(--space-lg)` (24px); sections (`.sec`) use `margin: var(--space-xl) 0 var(--space-sm)`; cards (`.card`, `.sp-strip`) use `margin-bottom: var(--space-md)`; filter/pill rows (`.pill-bar`, `.cal-bar`) use `margin-bottom: var(--space-sm)`.
  - **Inner spacing**: Cards use `padding: var(--space-md) var(--space-lg)`; dialogs/drawers use `padding: var(--space-lg)`; compact cards (`.kb-c`) use `padding: var(--space-xs) var(--space-sm)` and `gap: var(--space-2xs)`; pill/filter groups use `gap: var(--space-2xs)`; form labels (`dialog label`, `.lab`) use `margin: var(--space-sm) 0 var(--space-2xs)`.
  - **No inline spacing hacks in JS**: Rely on `dialog h3`, `.card > h3:first-child`, `.frow > button:last-child`, `.dlg-h`, `.dlg-sub`, and `.hd-sub` instead of inline `style="margin-top:0"` or `style="margin-left:auto"`.

## Automated Enforcement

`npm run check` (`scripts/check.mjs`) enforces key shared-parent invariants and runs in CI. Always run `npm run format:check && npm run check && npm test` before finishing changes.
