"use client";

import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { PremiumSpinner } from "./LoadingPrimitives";

interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: number;
  children: ReactNode;
}

/**
 * Shared native `<dialog>` modal primitive with `closedby="any"`, Safari
 * backdrop-click fallback, Escape handling, and 44px minimum touch target header.
 */
export function ModalDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  maxWidth = 540,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.setAttribute("closedby", "any");

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || e.target !== dialog) return;
    // Keyboard-triggered click events report (0, 0); ignore them.
    if (e.clientX === 0 && e.clientY === 0) return;

    const rect = dialog.getBoundingClientRect();
    const clickedOutside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (clickedOutside) {
      onClose();
    }
  };

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      className="patrakosh-dialog"
      style={{ width: `min(${maxWidth}px, calc(100vw - 20px))` }}
    >
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="heading-tight text-base font-bold text-[var(--text-primary)]">
            {title}
          </h2>
          {subtitle ? <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="pressable btn-ghost-hover inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-stone-500"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  isLoading?: boolean;
}

/**
 * Non-blocking confirmation modal replacing native `window.confirm()`.
 */
export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  isDestructive = false,
  isLoading = false,
}: ConfirmDialogProps) {
  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title={title} maxWidth={440}>
      <div className="space-y-5 p-5">
        <p className="prose-cap text-sm text-slate-600">{message}</p>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={isLoading}
            onClick={onClose}
            className="pressable btn-secondary-hover inline-flex h-11 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void onConfirm()}
            className={`pressable inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] disabled:opacity-60 ${
              isDestructive
                ? "bg-red-600 hover:bg-red-700"
                : "btn-primary-hover bg-[var(--brand-primary)]"
            }`}
          >
            {isLoading ? <PremiumSpinner className="h-4 w-4" /> : null}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
