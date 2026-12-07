import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export type StatusTone = 'success' | 'error' | 'warning' | 'info';

const icons = { info: Info, success: CheckCircle2, warning: AlertTriangle, error: OctagonAlert } satisfies Record<StatusTone, unknown>;

export type InlineStatusProps = {
  tone?: StatusTone;
  title?: ReactNode;
  /** The message. Nothing (null, false, '') renders nothing, so the status leaves the DOM with its state. */
  children?: ReactNode;
  /** One fitting action, e.g. a Button or a link. Only where the case needs one. */
  action?: ReactNode;
  /**
   * How the status is announced. Defaults: error → "alert" (interrupts); success, info and warning →
   * "status" (polite). Use "none" for a status that is part of the page from its first render.
   */
  announce?: 'alert' | 'status' | 'none';
  /** Icon and text without the box, for a short status in a row of controls (beside the button that caused it). */
  compact?: boolean;
  /** For aria-describedby on the control the status is about. */
  id?: string;
  className?: string;
  testId?: string;
};

/**
 * Feedback inside the page, next to what caused it: a confirmed success, an error, a warning or current-state
 * information. It stays until the next change of its state and never hides on a timer. Errors always use it,
 * never only a toast.
 */
export function InlineStatus({ tone = 'info', title, children, action, announce, compact = false, id, className, testId }: InlineStatusProps) {
  if ((children == null || children === false || children === '') && !title) return null;
  const Icon = icons[tone];
  const mode = announce ?? (tone === 'error' ? 'alert' : 'status');
  return (
    <div id={id} className={cn('rf-status', `rf-status--${tone}`, compact && 'rf-status--compact', className)} role={mode === 'none' ? undefined : mode} data-testid={testId}>
      <Icon className="rf-status__icon" aria-hidden />
      <div className="rf-status__body">
        {title && <strong className="rf-status__title">{title}</strong>}
        {children}
      </div>
      {action && <div className="rf-status__action">{action}</div>}
    </div>
  );
}
