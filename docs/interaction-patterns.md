# Reflect — Interaction Pattern Inventory

Blueprint v3, Phase 4. Audited on `main` at 71e63d6 (2026-11-30). Covers every interaction pattern in `artifacts/shift-market/src` and the rule each one follows from now on. Tokens and component APIs are covered in `design-tokens.md` and `ui-components.md`; this document does not repeat them.

Status keys: **OK** works and is consistent · **Gap** works, but is inconsistent or incomplete · **Missing** not built.

## Summary

| # | Pattern | Where | Status | Fix |
|---|---|---|---|---|
| 1 | Period and comparison | Overview, Attention, Products, Advertising | OK | Comparison picker uses the shared `Select` (I-1, done) |
| 2 | Filters inside a screen | Products | OK | Rule recorded; no change |
| 3 | Picking one item (product, client) | Products, Content, Media plans, Data | OK | Content keeps the picked product in the URL (I-5, done) |
| 4 | Search, sorting, bulk actions | — | Not used | Not added: no screen needs them today |
| 5 | Modal dialog | External media (new campaign) | OK | Shared `Dialog` with a focus trap, focus return and scroll lock (I-2, done) |
| 6 | Drawer | Mobile menu | OK | Uses the shared `useFocusTrap` (I-2, done) |
| 7 | Popovers | Term hints, workspace switcher | OK | Rule recorded |
| 8 | Confirming destructive actions | Settings, team | OK | D-I1 decided: hold to confirm stays; visible hint added (I-3) |
| 9 | Feedback after an action | 6 places | OK | Shared `InlineStatus` and one `Toast` (I-4, done) |
| 10 | Keyboard and focus | Everywhere | OK | Visible focus on the "Needs attention" row link; the External media campaign opens from a button (I-6, done) |
| 11 | Remembering choices | Language, period, demo, sales file, selections | OK | Rule below; I-5 done |
| 12 | Native form controls | 7 raw `<select>`, raw inputs in 10 screens | Gap | Phase 8, screen by screen (the shell language and comparison pickers are done in I-1) |

## 1. Period and comparison

- **Now.** `PeriodBar` (`components/seller.tsx`) is a segmented control: buttons with `aria-pressed`, plus a native `<select>` for the comparison. The choice is stored in `localStorage` (`lib/period.tsx`), so it is the same on every screen and survives a reload.
- **Rule.** One period for the whole app, changed only by `PeriodBar`. Screens that do not depend on the period (Competitors, Content, Media plans, External media, Assistant, Data, Settings) do not show it.
- **Done (I-1).** The comparison picker is the shared `Select` (`size="sm"`, label kept for screen readers only). Its accessible name is now "Comparison"; before, it repeated the group's name "Period", so a screen reader did not say what it changes.

## 2. Filters inside a screen

- **Now.** Products filters by decision (All, Scale, Fix and so on) with a button row (`aria-pressed`). The matrix summary cards filter the same way. A filter with no results shows a filtered empty state with its own wording and a "Show all" action; it is never an error and never the plain "no products" state.
- **Rule.** This is the reference for any future filter:
  - the applied filter is visibly pressed;
  - an empty result says which filter caused it and offers a reset;
  - a screen-local filter is not remembered after leaving the screen.

## 3. Picking one item

| Screen | What is picked | Kept in URL | Control |
|---|---|---|---|
| Products | product (economics panel) | yes, `?sku=` (links from Needs attention use it) | row link |
| Media plans | client | yes, `?client=` | native `<select>` |
| Content | product | yes, `?sku=` (I-5) | native `<select>` |
| Data (import) | file type and column mapping | no (one-off form) | native `<select>` |

- **Rule.** A pick that changes what the whole screen shows goes in the URL, so it survives a reload and can be linked to. Form inputs do not.
- **Done (I-5).** Content keeps the picked product in the URL.
  - **Format.** `/content?sku=<SKU>`: the product's SKU exactly as the API returns it (`products[].sku`), URL-encoded. Never the name or a list position.
  - **No id.** The API's default product is shown and the URL is left as it is.
  - **Restore.** On load and on Back/Forward the page reads `sku` from the URL and asks the API for that product. While it loads, the page shows its loading outline, never the "no products" state.
  - **Invalid, removed or empty id.** The API answers with its default product. The page drops `sku` from the URL with `replace` (a correction, not a new history entry) and shows that product, the same as with no id. Until the URL is corrected the page keeps the loading outline, so the picker and the URL never disagree.
  - **History.** A pick in the picker is one `push`. Only the correction above uses `replace`.
  - **Other parameters.** Changing `sku` keeps every other query parameter (`lib/url-state.ts`).
  - **Demo.** The demo analysis always answers with its first product, so in demo a pick falls back to it and `sku` is dropped, as before I-5.

## 4. Search, sorting, bulk actions

None of the screens has search, sortable columns or bulk selection; the only checkboxes are in the client picker. The longest list (Products) is grouped by decision and already filterable. Per Blueprint ("where supported"), none of these is added without a user need. If a table grows past about 50 rows, revisit sorting first.

## 5. Modal dialog

- **Before I-2.** One modal, "Add campaign event" on External media, with its own overlay: Tab could leave it, focus did not return to "Add campaign", the page behind still scrolled, and its styles were separate from `components/ui`.
- **Done (I-2).** Every dialog uses the shared `Dialog` (`components/ui/dialog.tsx`); its API is in `ui-components.md`. The page keeps form state, validation and requests; `Dialog` does only the overlay:
  - **Focus.** On open, focus moves to the first control in the content (or `initialFocus`), else the first control at all, else the panel itself (`tabIndex=-1`). Tab and Shift+Tab wrap inside. If focus is lost to the page (a focused button was disabled or removed), the next Tab or Escape still lands in the dialog. On close or unmount, focus returns to the element that opened it, if that element is still in the document.
  - **Closing.** Escape, a click that starts and ends on the backdrop itself (a drag out of a field does not close), the × button (`closeLabel`, translated by the page) and the page's own Cancel. While `pending` (e.g. saving), Escape and the backdrop are ignored so the dialog is not closed halfway; × and Cancel stay as deliberate exits.
  - **Keys.** Keys typed in the dialog do not reach listeners of the page behind it. Listeners are removed on close and on unmount.
  - **Scroll.** Page scroll is locked while it is open. The lock is counted across overlays: the first saves `body.style.overflow`, the last puts back exactly that value, also when an overlay unmounts without closing.
  - **Semantics.** `role="dialog"`, `aria-modal="true"`, `aria-labelledby` on the title, `aria-describedby` on the description when there is one (ids from `useId`), `aria-busy` while pending.
  - **Look.** `surface-raised`, `border`, `radius-xl`, `shadow-2`, `--rf-overlay`; title 20 px semibold sans. At most 520 px wide, never wider or taller than the screen, inside the phone's safe areas; the content scrolls, the header and actions stay in view. Rendered into `<body>`, so page layout cannot clip it.
  - **Actions.** Bottom right: secondary first, primary last. On a phone (≤ 760 px) the buttons share the row and wrap to full width when they do not fit.
  - **Motion.** A short fade and rise on `--rf-duration` / `--rf-ease-out`; none with reduced motion.
- **Campaign dialog.** "Add campaign event" now uses `Dialog`. Unchanged: the title and description, the six fields and their labels, the native form submit (the submit button sits in the actions and is tied to the form with `form`), the required-fields and date checks, the request, no double submit while saving, the error inside the dialog (`role="alert"`), Cancel and ×, and on success: close, select the new campaign, refresh the list, show the confirmation. The buttons are now the shared `Button` (the primary shows a spinner and `aria-busy` while saving).
- **Rule.** Every dialog uses `Dialog`: a title, the actions at the bottom right (secondary first, primary last), no own overlay or focus code. Avoid a dialog on top of a dialog (Blueprint 6.3); the scroll lock and the trap stack allow it, but only the newest dialog handles keys that land outside both.

## 6. Drawer

The mobile menu (`components/shell.tsx`) traps focus, closes on Escape, returns focus to the menu button and locks page scroll. Since I-2 it does this through the same `useFocusTrap` as `Dialog` (`components/ui/use-focus-trap.ts`); its behaviour is unchanged, and keys typed in it no longer reach listeners of the page behind it.

## 7. Popovers

- **Term hints** (`Hint` in `components/common.tsx`).
  - Open on hover where hover exists, and on tap or keyboard focus otherwise.
  - Close on Escape, an outside click, scroll or resize.
  - Rendered in a portal, kept inside the viewport, and tied to the trigger with `aria-describedby`.
- **Workspace switcher.** A list in the sidebar: Escape closes the list (not the menu around it) and returns focus to the switcher.
- **Rule.** Popovers show information or a short choice, never a form. Anything with fields is a `Dialog`.

## 8. Confirming destructive actions

- **Now.** Every destructive action uses `HoldButton` (`components/motion.tsx`), where the user presses and holds to confirm:
  - disconnecting a source (Settings);
  - signing out on all devices (Settings);
  - removing a team member;
  - leaving a workspace.

  It works with the keyboard (hold Space or Enter), shortens for reduced motion and carries a description for screen readers.
- **Not confirmed:** removing an uploaded sales file on Overview. It only deletes a local copy that can be uploaded again, so it stays without confirmation.
- **Owner decision D-I1 (2026-12-02): hold-to-confirm stays** as the one pattern for destructive actions. No `ConfirmDialog` is built, and plan item 6.2 is dropped. The C01 rule in `visual-direction.md` (П7) is updated to match.
- **Rule.**
  - Every destructive action is a `HoldButton`, and its label names the action.
  - `description` says what happens, for screen readers and the mouse tooltip.
  - A press released before the hold completes does nothing and shows "Hold" («Удерживайте») in place of the label for 2.5 s; all labels share one grid cell, so the button never changes width under the pointer. This matters on a phone, where there is no tooltip.
  - A new destructive action uses the same component; no other confirmation style is added.

## 9. Feedback after an action

- **Before I-4.** Six places, four different ways:

| Where | After | How before I-4 |
|---|---|---|
| External media | campaign added | fixed toast at the bottom right (`.toast-note`, own colours), hid itself after 3.5 s on an uncleared timer |
| Product economics | costs saved | inline "Saved" text next to the button |
| Team | invitation link copied | button icon and text changed to "Copied"; a failed copy said nothing |
| Overview, sales file | file loaded, removed or failed | paragraph above the chart, `role="status"` even for the error |
| Action cards | verdict sent | button state changes; a failed save quietly undid the choice |
| All forms | error | inline `role="alert"` text (`.form-error`, `.campaign-form-error`, `.report-notice.error`, plain `.negative`) |

- **Done (I-4).** One inline component and one toast (`components/ui`, API in `ui-components.md`):

| Where | After | Now |
|---|---|---|
| External media | campaign added | `Toast` success, only after the API confirms and the dialog has closed; key `campaign-created`, so one operation gives one toast. Validation and request errors stay inside the dialog as `InlineStatus` error; Cancel, × and a pending save give no toast |
| Product economics | costs saved / not saved | `InlineStatus` compact next to Save: success (`status`) or error (`alert`); a new save clears the last result first |
| Team | link copied / not copied | `InlineStatus` compact next to Copy: "Copied" (`status`), or an error asking to copy by hand (`alert`, new text); the button keeps its label |
| Overview, sales file | file loaded / removed / failed | `InlineStatus` above the chart: success, info, or error (`alert`); a new upload clears the last result first |
| Action cards | verdict sent / not sent | the pressed button still shows the answer; after the API confirms, "Answer saved" (`status`), after a failure an error (`alert`, new text) next to the buttons |
| Forms | error | `InlineStatus` error (`role="alert"`): sign-in and sign-up, password reset, invitation link, connections in Settings (still tied to the field with `aria-describedby`), onboarding token, workspace create and team, media plan create, data import, campaign dialog |

- **Rule.**
  - **Default:** an `InlineStatus` next to the control that caused it (`role="status"`, success tone), which stays until the next change. It never hides on a timer.
  - **Toast:** only when that control is gone, for example a dialog that closed after saving, and only after the success is confirmed. One shared `Toast`, `role="status"`, hiding itself after about 4 s; it has no error tone.
  - **Errors:** always inline, next to what failed, with `role="alert"`; never only in a toast. A field's own message (e.g. the error under a cell in a table) counts as inline.
  - **Current state** (connection status, data notes) is an inline `info` or `warning`, not a success.
- **Left as they are (follow-ups).** Load failures keep their shared `ErrorState` / `BlockError` (already built on the inline component). The per-row messages in tables (a media plan fact, a file in the Data import list) and the assistant's error bubble stay as the field's or message's own text.

## 10. Keyboard and focus

- **OK.**
  - A global `:focus-visible` ring in the accent colour.
  - A skip link to the main content.
  - Controls are native buttons, links and inputs. The only exception is the drawer backdrop (a pointer shortcut; Escape and the close button do the same).
  - Escape closes every overlay.
- **Before I-6.**
  - The "Needs attention" row link (`.attention-go`) removes the outline on focus and only changes its background, which is too faint to see on a dark row.
  - On External media the whole campaign row is clickable (`<tr tabIndex=0>` with Enter and Space). Its `aria-selected` is not valid on a plain table row, so screen readers do not say which campaign is open.
- **Done (I-6).** The attention link keeps the standard focus ring (2 px accent outline) on top of its hover background. The campaign name is a button inside the row (`.row-link`, the same as Products), with `aria-pressed` for the open campaign; the row has no `tabIndex`, key handler or `aria-selected` any more, and a pointer click anywhere on the row still opens the campaign.

## 11. Remembering choices

| What | Where kept | Lifetime |
|---|---|---|
| Interface language | `localStorage` | until changed |
| Period and comparison | `localStorage` | until changed |
| Demo mode | `sessionStorage` | the browser tab |
| Open workspace | `sessionStorage`, with the session on the server as the default for a new tab | the browser tab, until sign-out |
| Partners' report (brand overview) | server, one per workspace; in the demo `sessionStorage` | until replaced or cleared; in the demo, until the demo is left |
| Picked product or client | URL (Products, Content, Media plans) | the link |
| Filters inside a screen | memory | the visit |

- **Rule.**
  - Personal preferences go in `localStorage`, wrapped in `try`/`catch` as now.
  - What the screen shows goes in the URL.
  - Short-lived view state stays in memory.
  - No new server-side preferences without a Phase 9 decision.

## 12. Native form controls

The shell language picker (sidebar and phone top bar) and the comparison picker use the shared `Select` (I-1). Seven raw `<select>` elements remain:
- language on the landing page;
- Content product and event type;
- Data import (two);
- team role and invitation role.

Raw `<input>` elements appear in 10 screens. Moving them to `TextField` and `Select` (`components/ui/field.tsx`) is part of each screen's Phase 8 PR.

## Phase 4 work, in order

One PR each. None changes the API, the data or the calculations.

| ID | PR | Depends on |
|---|---|---|
| I-1 | Language and comparison pickers use the shared `Select` — done | — |
| I-2 | Shared `Dialog` (focus trap, focus return, scroll lock); the campaign modal moves to it — done | — |
| I-3 | Hold-to-confirm: visible "Hold" after a short press; the button keeps its width while held; D-I1 recorded in C01 — done | D-I1 |
| I-4 | Shared inline status and `Toast`; the six feedback places move to them — done | I-2 |
| I-5 | Content keeps the picked product in the URL — done | — |
| I-6 | Visible focus on the "Needs attention" row link; the External media campaign row uses a button — done | — |

Phase 4 is done when I-1 to I-6 are merged and this document is updated to show every row as OK. With I-6 every Phase 4 task is merged; the one row left as a gap, native form controls (row 12), moves screen by screen in Phase 8.
