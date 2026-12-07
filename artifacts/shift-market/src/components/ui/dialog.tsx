import { useId, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { IconButton } from './button';
import { focusableIn, useFocusTrap } from './use-focus-trap';

export type DialogProps = {
  /** Controlled: the dialog is shown only while this is true. */
  open: boolean;
  /** Called on Escape, a click on the backdrop and the close button. The page decides whether to close. */
  onClose: () => void;
  /** Visible heading; names the dialog (aria-labelledby). */
  title: ReactNode;
  /** One or two lines under the title; read with the name (aria-describedby). */
  description?: ReactNode;
  /** Accessible name and tooltip of the × button, already translated. Leave out for no × button. */
  closeLabel?: string;
  /** Content. Scrolls inside the dialog when it is taller than the screen; the actions stay in view. */
  children: ReactNode;
  /** Buttons at the bottom: the secondary action first, the primary one last. */
  actions?: ReactNode;
  /**
   * Work in progress (e.g. saving): Escape and backdrop clicks are ignored, so the dialog is not closed
   * by accident halfway, and the panel reports aria-busy. The × button and the page's own Cancel still work.
   */
  pending?: boolean;
  /** What gets focus when the dialog opens. Defaults to the first control in the content, then the first control at all. */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
  'data-testid'?: string;
  /** Test id of the × button. */
  closeTestId?: string;
};

/**
 * Modal dialog. It handles only the overlay: focus (see useFocusTrap), Escape and backdrop closing,
 * page scroll lock, semantics and look. Form state, validation and requests stay in the page.
 *
 * The panel is rendered into <body>, so page layout (overflow, stacking, transforms) cannot clip or cover it.
 * A form whose submit button sits in `actions` links it with the `form` attribute: <Button type="submit" form={id}>.
 */
export function Dialog({ open, onClose, title, description, closeLabel, children, actions, pending = false, initialFocus, className, 'data-testid': testId, closeTestId }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const pressedOnBackdrop = useRef(false);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-description`;

  const onKeyDown = useFocusTrap({
    open,
    container: panel,
    onEscape: () => { if (!pending) onClose(); },
    initialFocus: () => initialFocus?.current ?? focusableIn(body.current)[0],
  });

  if (!open) return null;

  // Only a click that both starts and ends on the backdrop closes: selecting text in a field and
  // releasing the mouse outside the panel must not throw the form away.
  const onBackdropDown = (event: MouseEvent<HTMLDivElement>) => { pressedOnBackdrop.current = event.target === event.currentTarget; };
  const onBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    const fromBackdrop = pressedOnBackdrop.current && event.target === event.currentTarget;
    pressedOnBackdrop.current = false;
    if (fromBackdrop && !pending) onClose();
  };

  const dialog = (
    <div className="rf-dialog-backdrop" onMouseDown={onBackdropDown} onClick={onBackdropClick} data-testid={testId ? `${testId}-backdrop` : undefined}>
      <div
        ref={panel}
        className={cn('rf-dialog', className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        aria-busy={pending || undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-testid={testId}
      >
        <div className="rf-dialog__header">
          <div className="rf-dialog__heading">
            <h2 className="rf-dialog__title" id={titleId}>{title}</h2>
            {description && <p className="rf-dialog__description" id={descriptionId}>{description}</p>}
          </div>
          {closeLabel && <IconButton className="rf-dialog__close" size="sm" label={closeLabel} icon={<X />} onClick={onClose} data-testid={closeTestId} />}
        </div>
        <div className="rf-dialog__body" ref={body}>{children}</div>
        {actions && <div className="rf-dialog__actions">{actions}</div>}
      </div>
    </div>
  );
  // Server rendering (unit tests) has no document to portal into; the markup is the same.
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
