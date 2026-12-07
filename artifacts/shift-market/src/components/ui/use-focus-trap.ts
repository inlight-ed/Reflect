import { useEffect, useLayoutEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';

/**
 * What can take focus with Tab. Disabled controls, hidden elements and tabindex="-1" are filtered out
 * by `focusableIn`, not here, so the selector stays readable.
 */
const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'iframe',
  'summary',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[tabindex]',
].join(',');

/** Elements inside `root` that Tab can reach, in tab order of the document (positive tabindex is not used in the app). */
export function focusableIn(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => {
    if (element.tabIndex < 0) return false;                       // tabindex="-1", and elements that are not focusable at all
    if (element.matches(':disabled')) return false;               // includes controls inside a disabled <fieldset>
    if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    if (!element.getClientRects().length) return false;           // display: none, or inside it
    return getComputedStyle(element).visibility !== 'hidden';
  });
}

/*
 * Page scroll lock shared by every overlay. The first overlay to open saves body.style.overflow;
 * the last one to close puts back exactly that value. A drawer and a dialog open at once (or one
 * unmounted without closing) therefore never unlock the page early or leave it locked.
 */
let scrollLocks = 0;
let savedOverflow = '';
function lockScroll() {
  if (scrollLocks === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  scrollLocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    scrollLocks -= 1;
    if (scrollLocks === 0) document.body.style.overflow = savedOverflow;
  };
}

/** Tab and Escape inside an open trap. */
function handleTrapKey(event: KeyboardEvent | ReactKeyboardEvent, panel: HTMLElement | null, onEscape: (() => void) | undefined) {
  if (!panel) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    onEscape?.();
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusableIn(panel);
  if (!items.length) { event.preventDefault(); panel.focus(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement as HTMLElement | null;
  // Between two controls the browser moves focus itself (this keeps Tab between the parts of a date field).
  // The trap acts only at the ends, and when focus is somewhere Tab would leave from (the panel itself, <body>).
  if (!active || !items.includes(active)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
  else if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
}

/** Open traps, newest last. Only the newest one reacts to keys that land outside every overlay. */
const openTraps: symbol[] = [];

export type FocusTrapOptions = {
  /** Whether the overlay is open. The trap starts when this turns true and stops when it turns false or the component unmounts. */
  open: boolean;
  /** The overlay panel. Focus stays inside it; it gets focus itself (needs tabIndex={-1}) when nothing inside can. */
  container: RefObject<HTMLElement | null>;
  /** Called on Escape. Leave it out, or return without closing, to keep the overlay open (e.g. while saving). */
  onEscape?: () => void;
  /** Element to focus first. Defaults to the first focusable element in the panel, then the panel itself. */
  initialFocus?: () => HTMLElement | null | undefined;
};

/**
 * Modal focus behaviour for a dialog or a drawer:
 * - remembers the element that had focus when it opened and moves focus inside;
 * - Tab and Shift+Tab wrap around inside the panel, also when focus was lost to the page
 *   (e.g. the focused button was disabled or removed);
 * - Escape calls `onEscape`;
 * - locks page scroll (see `lockScroll`);
 * - on close or unmount, removes its listeners and gives focus back to the opener, if it is still in the document.
 *
 * Returns a keydown handler to put on the panel (`onKeyDown`). It handles Tab and Escape and stops every
 * key there, so shortcuts and listeners of the page behind never see keys typed in the overlay.
 * A control inside that handles Escape itself (e.g. a list that closes first) stops it before it gets here.
 */
export function useFocusTrap({ open, container, onEscape, initialFocus }: FocusTrapOptions) {
  // Callbacks are read through refs, so a new function on every render does not restart the trap
  // (which would move focus back to the first field while the user types).
  const escapeRef = useRef(onEscape);
  const initialRef = useRef(initialFocus);
  useLayoutEffect(() => {
    escapeRef.current = onEscape;
    initialRef.current = initialFocus;
  });

  useEffect(() => {
    if (!open) return;
    const panel = container.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const id = Symbol('focus-trap');
    openTraps.push(id);
    const target = initialRef.current?.() ?? focusableIn(panel)[0] ?? panel;
    target?.focus({ preventScroll: true });

    // Keys typed inside the panel go through the returned onKeyDown. This catches the rest:
    // focus was lost to <body> or the page, for example because the focused control was disabled.
    const onDocumentKey = (event: KeyboardEvent) => {
      if (openTraps[openTraps.length - 1] !== id) return;
      if (panel && event.target instanceof Node && panel.contains(event.target)) return;
      if (event.key === 'Tab' || event.key === 'Escape') handleTrapKey(event, panel, escapeRef.current);
    };
    document.addEventListener('keydown', onDocumentKey);
    const unlock = lockScroll();

    return () => {
      document.removeEventListener('keydown', onDocumentKey);
      unlock();
      const at = openTraps.indexOf(id);
      if (at !== -1) openTraps.splice(at, 1);
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, container]);

  return (event: ReactKeyboardEvent) => {
    handleTrapKey(event, container.current, escapeRef.current);
    event.stopPropagation();
  };
}
