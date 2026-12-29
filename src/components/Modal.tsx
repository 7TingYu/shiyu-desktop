import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icons';
import { cx } from '../utils';

interface ModalProps {
  title?: ReactNode;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg';
  showClose?: boolean;
  className?: string;
  closeOnBackdrop?: boolean;
}

const modalStack: symbol[] = [];

export function Modal({
  title,
  subtitle,
  children,
  footer,
  onClose,
  size = 'md',
  showClose = true,
  className,
  closeOnBackdrop = true,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const token = Symbol('modal');
    modalStack.push(token);
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    if (dialog) {
      const auto = dialog.querySelector<HTMLElement>('[data-autofocus]');
      const target = auto || dialog.querySelector<HTMLElement>('input, textarea, select, button:not(.modal-close)');
      if (target) {
        setTimeout(() => {
          try {
            target.focus();
            if (target instanceof HTMLInputElement && auto) target.select();
          } catch {
            // ignore focus errors
          }
        }, 30);
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      }
      if (event.key === 'Tab' && dialog) {
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const index = modalStack.indexOf(token);
      if (index >= 0) modalStack.splice(index, 1);
      if (previous && typeof previous.focus === 'function') {
        try {
          previous.focus();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={cx('modal', size === 'sm' && 'modal-sm', size === 'lg' && 'modal-lg', className)}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        {title !== undefined && (
          <div className="modal-head">
            <div className="modal-head-text">
              <h3 className="modal-title">{title}</h3>
              {subtitle && <p className="modal-sub">{subtitle}</p>}
            </div>
            {showClose && (
              <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="关闭">
                <Icon name="x" size={18} />
              </button>
            )}
          </div>
        )}
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
