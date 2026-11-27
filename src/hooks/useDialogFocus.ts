/**
 * Shared focus-management behaviour for modal dialogs and drawers.
 *
 * Both overlays must trap Tab inside the panel, close on Escape and return
 * focus to the element that opened them. Keeping that logic in one hook makes
 * the behaviour consistent and prevents keyboard users from becoming stranded.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';

/** Configuration for `useDialogFocus`. */
export interface DialogFocusOptions {
  /** Whether the dialog is currently rendered. */
  open: boolean;
  /** Ref of the element that contains all focusable descendants. */
  containerRef: RefObject<HTMLElement | null>;
  /** Optional element to focus when the dialog opens. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Called when Escape is pressed while the dialog is open. */
  onClose: () => void;
  /** Delay before moving focus; use 0 for an immediate focus change. */
  focusDelayMs?: number;
}

/** Selector covering interactive elements that participate in the Tab order. */
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Wrap keyboard focus at the boundaries of a dialog container.
 * @param event - React keyboard event from the dialog container.
 * @param container - Dialog container element.
 * @returns Nothing.
 */
export function trapDialogFocus(event: ReactKeyboardEvent<HTMLElement>, container: HTMLElement | null): void {
  if (event.key !== 'Tab' || !container) return;
  const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => !element.hasAttribute('hidden'),
  );
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Close the active dialog when the user presses Escape anywhere in the document.
 * @param open - Whether the dialog is currently rendered.
 * @param onClose - Callback that dismisses the dialog.
 * @returns Nothing.
 */
function useEscapeKey(open: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);
}

/**
 * Manage dialog focus, Escape handling and focus restoration.
 * @param options - Dialog refs, open state and close callback.
 * @returns A `keydown` handler to attach to the dialog container for Tab trapping.
 */
export function useDialogFocus({
  open,
  containerRef,
  initialFocusRef,
  onClose,
  focusDelayMs = 20,
}: DialogFocusOptions): (event: ReactKeyboardEvent<HTMLElement>) => void {
  const openerRef = useRef<HTMLElement | null>(null);
  useEscapeKey(open, onClose);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target = initialFocusRef?.current ?? containerRef.current;
    const focusTimer =
      focusDelayMs === 0 ? null : window.setTimeout(() => target?.focus(), focusDelayMs);
    if (focusDelayMs === 0) target?.focus();

    return () => {
      if (focusTimer !== null) window.clearTimeout(focusTimer);
      openerRef.current?.focus();
    };
  }, [open, containerRef, initialFocusRef, focusDelayMs]);

  return useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => trapDialogFocus(event, containerRef.current),
    [containerRef],
  );
}
