# Interaction patterns

The rule each interaction follows in `artifacts/shift-market/src`. Tokens: [`design-tokens.md`](design-tokens.md). Component APIs: [`ui-components.md`](ui-components.md).

## 1. Period and comparison

- `PeriodBar` (`components/seller.tsx`) is a segmented control (`aria-pressed`) plus a `Select` for the comparison. The choice is stored in `localStorage` (`lib/period.tsx`), so it is the same on every screen and survives a reload.
- One period for the whole app, changed only by `PeriodBar`. Screens that do not depend on the period (Competitors, Content, Media plans, External media, Assistant, Data, Settings) do not show it.

## 2. Filters inside a screen

Products is the reference: a button row by decision, and the matrix cards filter the same way.

- The applied filter is visibly pressed.
- An empty result says which filter caused it and offers a reset; it is never an error and never the plain "no products" state.
- A screen-local filter is not remembered after leaving the screen.

## 3. Picking one item

| Screen | What is picked | Kept in URL |
|---|---|---|
| Products | product (economics panel) | `?sku=` (links from Needs attention use it) |
| Content | product | `?sku=` |
| Media plans | client | `?client=` |
| Data (import) | file type and column mapping | no, a one-off form |

A pick that changes what the whole screen shows goes in the URL, so it survives a reload and can be linked to. Form inputs do not. For `/content?sku=<SKU>`:

- **Format.** The SKU exactly as the API returns it, URL-encoded. Never the name or a list position.
- **No SKU.** The API's default product is shown and the URL is left as it is.
- **Unknown or removed SKU.** The API answers with its default product; the page drops `sku` with `replace` and shows that product. Until then it keeps the loading outline, so the picker and the URL never disagree.
- **History.** A pick is one `push`; only the correction above uses `replace`. Other query parameters are kept (`lib/url-state.ts`).
- **Demo.** The demo analysis always answers with its first product, so `sku` is dropped.

## 4. Search, sorting, bulk actions

Not used: no screen has a stated need. If a table grows past about 50 rows, revisit sorting first.

## 5. Modal dialog

Every dialog uses the shared `Dialog` (`components/ui/dialog.tsx`): a title, actions at the bottom right (secondary first, primary last), no own overlay or focus code. The page keeps form state, validation and requests.

- **Focus.** On open, focus moves to the first control in the content (or `initialFocus`), else the first control at all, else the panel. Tab and Shift+Tab wrap inside. On close or unmount, focus returns to the element that opened the dialog, if it is still in the document.
- **Closing.** Escape, a click that starts and ends on the backdrop (a drag out of a field does not close), the × button and the page's own Cancel. While `pending`, Escape and the backdrop are ignored; × and Cancel stay as deliberate exits.
- **Keys** typed in the dialog do not reach listeners of the page behind it.
- **Scroll.** Page scroll is locked while it is open, counted across overlays.
- **Semantics.** `role="dialog"`, `aria-modal`, `aria-labelledby`, `aria-describedby` when there is a description, `aria-busy` while pending.
- **Look.** At most 520 px wide, never larger than the screen; the content scrolls, the header and actions stay in view.
- Avoid a dialog on top of a dialog; only the newest one handles keys that land outside both.

## 6. Mobile menu

The menu (`components/shell.tsx`) uses the same `useFocusTrap` as `Dialog`: it traps focus, closes on Escape, returns focus to the menu button and locks page scroll.

## 7. Popovers

- **Term hints** (`Hint` in `components/common.tsx`) open on hover where hover exists, and on tap or keyboard focus otherwise. They close on Escape, an outside click, scroll or resize, stay inside the viewport and are tied to the trigger with `aria-describedby`.
- **Workspace switcher.** Escape closes the list, not the menu around it, and returns focus to the switcher.
- Popovers show information or a short choice, never a form. Anything with fields is a `Dialog`.

## 8. Confirming destructive actions

Every destructive action (disconnecting a source, signing out everywhere, removing a team member, leaving a workspace) is a `HoldButton` (`components/motion.tsx`): press and hold to confirm. No other confirmation style is added (owner decision, 2 December 2026).

- The label names the action; `description` says what happens.
- It works with the keyboard (hold Space or Enter) and shortens for reduced motion.
- A press released too early does nothing and shows "Hold" in place of the label for 2.5 s; the button never changes width.
- Removing an uploaded report from the demo is not confirmed: it only deletes a copy in the browser tab.

## 9. Feedback after an action

- **Default:** an `InlineStatus` next to the control that caused it (`role="status"`, success tone). It stays until the next change and never hides on a timer.
- **Toast:** only when that control is gone, for example a dialog that closed after saving, and only after the success is confirmed. It hides itself after about 4 s and has no error tone.
- **Errors:** always inline, next to what failed, with `role="alert"`; never only in a toast.
- **Current state** (connection status, data notes) is an inline `info` or `warning`, not a success.
- **Load failures** use the shared `ErrorState` / `BlockError`.

## 10. Keyboard and focus

- A global `:focus-visible` ring in the accent colour, a skip link to the main content, and Escape closes every overlay.
- Controls are native buttons, links and inputs. A table row that opens details has a button in it (`.row-link`, `aria-pressed`); the row itself has no `tabIndex` or key handler, though a pointer click anywhere on it may open the item.

## 11. Remembering choices

| What | Where kept | Lifetime |
|---|---|---|
| Interface language, period, comparison | `localStorage` | until changed |
| Demo mode | `sessionStorage` | the browser tab |
| Open workspace | `sessionStorage`, with the session on the server as the default for a new tab | the browser tab, until sign-out |
| Partners' report (brand overview) | server, one per workspace; in the demo `sessionStorage` | until replaced or cleared; in the demo, until the demo is left |
| Picked product or client | URL | the link |
| Filters inside a screen | memory | the visit |

- Personal preferences go in `localStorage`, wrapped in `try`/`catch`. What the screen shows goes in the URL. Short-lived view state stays in memory.

## 12. Form controls

Fields use `TextField` and `Select` (`components/ui/field.tsx`). Native controls stay where those do not fit: file inputs, checkboxes and radio buttons, compact inputs inside tables, the language picker on the landing page.
