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
| 5 | Modal dialog | External media (new campaign) | Gap | Shared `Dialog` with a focus trap and focus return (I-2) |
| 6 | Drawer | Mobile menu | OK | Its focus trap becomes the shared one (I-2) |
| 7 | Popovers | Term hints, workspace switcher | OK | Rule recorded |
| 8 | Confirming destructive actions | Settings, team | OK | D-I1 decided: hold to confirm stays; visible hint added (I-3) |
| 9 | Feedback after an action | 6 places, 4 different ways | Gap | Shared inline status and one toast (I-4) |
| 10 | Keyboard and focus | Everywhere | OK, two gaps | Visible focus on the "Needs attention" row link; the External media campaign row (I-6) |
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

- **Now.** There is one modal, "Add campaign event" on External media. It has `role="dialog"`, `aria-modal`, a title, Escape and backdrop-click closing, and focus on the first field.
- **Gaps.**
  - Tab can leave the dialog and reach the page behind it.
  - Focus does not return to the "Add campaign" button on close.
  - The page behind can still scroll.
  - The styles are separate from `components/ui` (own radius, colours and title font).
- **Rule.** Every dialog uses one shared `Dialog`:
  - focus moves into it, Tab stays inside, and Escape and the backdrop close it;
  - focus returns to the opener, and the page behind does not scroll;
  - it has a title (`aria-labelledby`), and the actions sit at the bottom right: secondary first, primary last.
- **Fix.** I-2 builds `Dialog` on the mobile drawer's existing `useFocusTrap` and moves the campaign modal onto it.

## 6. Drawer

The mobile menu (`components/shell.tsx`) traps focus, closes on Escape, returns focus to the menu button and locks page scroll. This is the reference behaviour that I-2 extracts for `Dialog`.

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

| Where | After | How now |
|---|---|---|
| External media | campaign added | fixed toast at the bottom right, hides itself |
| Product economics | costs saved | inline "Saved" text next to the button |
| Team | invitation link copied | button icon and text change to "Copied" |
| Overview, sales file | file loaded or removed | paragraph above the chart |
| Action cards | verdict sent | button state changes |
| All forms | error | inline `role="alert"` text |

- **Rule.**
  - **Default:** an inline status next to the control that caused it (`role="status"`, success tone), which stays until the next change.
  - **Toast:** only when that control is gone, for example a dialog that closed after saving. One shared `Toast`, `role="status"`, hiding itself after about 4 s, never for errors.
  - **Errors:** always inline, next to what failed, with `role="alert"`; never only in a toast.
- **Fix.** I-4 adds the shared inline status and `Toast` and moves the six places onto them. The External media toast is the one legitimate toast today.

## 10. Keyboard and focus

- **OK.**
  - A global `:focus-visible` ring in the accent colour.
  - A skip link to the main content.
  - Controls are native buttons, links and inputs. The only exceptions are the drawer backdrop (a pointer shortcut; Escape and the close button do the same) and the External media campaign row (below).
  - Escape closes every overlay.
- **Gaps.**
  - The "Needs attention" row link (`.attention-go`) removes the outline on focus and only changes its background, which is too faint to see on a dark row.
  - On External media the whole campaign row is clickable (`<tr tabIndex=0>` with Enter and Space). Its `aria-selected` is not valid on a plain table row, so screen readers do not say which campaign is open.
- **Fix (I-6).** The attention link keeps the standard focus ring. The campaign name becomes a button inside the row, the same way Products opens a product, with `aria-pressed` for the open campaign; a pointer click on the row still works.

## 11. Remembering choices

| What | Where kept | Lifetime |
|---|---|---|
| Interface language | `localStorage` | until changed |
| Period and comparison | `localStorage` | until changed |
| Demo mode | `sessionStorage` | the browser tab |
| Uploaded sales file (Overview) | `localStorage` | until removed |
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
| I-2 | Shared `Dialog` (focus trap, focus return, scroll lock); the campaign modal moves to it | — |
| I-3 | Hold-to-confirm: visible "Hold" after a short press; the button keeps its width while held; D-I1 recorded in C01 | D-I1 |
| I-4 | Shared inline status and `Toast`; the six feedback places move to them | I-2 |
| I-5 | Content keeps the picked product in the URL — done | — |
| I-6 | Visible focus on the "Needs attention" row link; the External media campaign row uses a button | — |

Phase 4 is done when I-1 to I-6 are merged and this document is updated to show every row as OK.
