import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { IconButton } from './button';

/**
 * A short confirmation for when the control that caused it is gone (e.g. a dialog that closed after saving).
 * There is deliberately no error tone: errors are shown inline, next to what failed (InlineStatus).
 */
export type ToastTone = 'success' | 'info' | 'warning';

export type ToastOptions = {
  /**
   * One operation, one toast: a toast with the same key replaces the one on screen (and restarts its time)
   * instead of adding a second one.
   */
  key?: string;
  /** Milliseconds on screen. null keeps it until closed by hand. Defaults to the provider's duration (about 4 s). */
  duration?: number | null;
  testId?: string;
};

export type ToastApi = {
  success: (message: string, options?: ToastOptions) => string;
  info: (message: string, options?: ToastOptions) => string;
  warning: (message: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
};

export type ToastItem = { id: string; tone: ToastTone; message: string; duration: number | null; testId?: string; version: number };

export const TOAST_DURATION = 4000;
/** At most this many on screen; the oldest goes first. No queue beyond that. */
export const TOAST_LIMIT = 3;

export type ToastAction = { type: 'show'; toast: ToastItem } | { type: 'dismiss'; id: string };

export function toastReducer(state: ToastItem[], action: ToastAction): ToastItem[] {
  if (action.type === 'dismiss') return state.some((toast) => toast.id === action.id) ? state.filter((toast) => toast.id !== action.id) : state;
  const existing = state.find((toast) => toast.id === action.toast.id);
  if (existing) return state.map((toast) => (toast === existing ? { ...action.toast, version: existing.version + 1 } : toast));
  return [...state, action.toast].slice(-TOAST_LIMIT);
}

/** Starts the auto-dismiss timer of one toast and returns its cleanup. A null duration starts nothing. */
export function startDismissTimer(duration: number | null, onDismiss: () => void): () => void {
  if (duration == null) return () => {};
  const timer = setTimeout(onDismiss, duration);
  return () => clearTimeout(timer);
}

const ToastContext = createContext<ToastApi | null>(null);

/** Shows a toast from anywhere under ToastProvider: `const toast = useToast(); toast.success(t('…'))`. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast needs a ToastProvider above it');
  return api;
}

const icons = { success: CheckCircle2, info: Info, warning: AlertTriangle } satisfies Record<ToastTone, unknown>;

function ToastView({ toast, closeLabel, onDismiss }: { toast: ToastItem; closeLabel: string; onDismiss: (id: string) => void }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const { id, duration, version } = toast;
  // Pointer over it or focus inside it holds the time; leaving starts it again in full.
  useEffect(() => (paused ? undefined : startDismissTimer(duration, () => onDismiss(id))), [id, duration, version, paused, onDismiss]);
  const Icon = icons[toast.tone];
  return (
    <div
      className={cn('rf-toast', `rf-toast--${toast.tone}`)}
      data-testid={toast.testId}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}
    >
      <Icon className="rf-toast__icon" aria-hidden />
      <p className="rf-toast__text">{toast.message}</p>
      <IconButton className="rf-toast__close" size="sm" label={closeLabel} icon={<X />} onClick={() => onDismiss(id)} />
    </div>
  );
}

/**
 * The live region and the toasts in it. The region is always in the DOM (empty when there is nothing to say),
 * so the first toast is announced. Toasts never take focus.
 */
export function ToastViewport({ toasts, closeLabel, onDismiss }: { toasts: ToastItem[]; closeLabel: string; onDismiss: (id: string) => void }) {
  return (
    <div className="rf-toasts" role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions text" data-testid="toast-region">
      {toasts.map((toast) => <ToastView key={toast.id} toast={toast} closeLabel={closeLabel} onDismiss={onDismiss} />)}
    </div>
  );
}

export type ToastProviderProps = {
  children: ReactNode;
  /** Accessible name and tooltip of each toast's close button, already translated. */
  closeLabel: string;
  /** Default time on screen in milliseconds. */
  duration?: number;
};

/** Mount once at the app root. Holds the toasts in React state; no globals, no event bus. */
export function ToastProvider({ children, closeLabel, duration = TOAST_DURATION }: ToastProviderProps) {
  const [toasts, dispatch] = useReducer(toastReducer, []);
  const counter = useRef(0);
  const dismiss = useCallback((id: string) => dispatch({ type: 'dismiss', id }), []);
  const api = useMemo<ToastApi>(() => {
    const show = (tone: ToastTone) => (message: string, options: ToastOptions = {}) => {
      counter.current += 1;
      const id = options.key ?? `toast-${counter.current}`;
      dispatch({ type: 'show', toast: { id, tone, message, duration: options.duration === undefined ? duration : options.duration, testId: options.testId, version: 0 } });
      return id;
    };
    return { success: show('success'), info: show('info'), warning: show('warning'), dismiss };
  }, [duration, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport toasts={toasts} closeLabel={closeLabel} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}
