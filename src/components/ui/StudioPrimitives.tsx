import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface WorkspaceHeaderProps {
  title: string;
  eyebrow?: string;
  description?: string;
  actions?: ReactNode;
}

export function WorkspaceHeader({
  title,
  eyebrow,
  description,
  actions,
}: WorkspaceHeaderProps) {
  return (
    <header className="flex flex-col gap-3 border-b border-[rgba(243,240,233,0.08)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="mb-1 text-[10.5px] font-semibold tracking-[0.18em] text-[#DDB77A] uppercase">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-3xl leading-none tracking-[-0.01em] text-[#F3F0E9] sm:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9599A5]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  testId?: string;
}

export function EmptyState({ icon, title, description, action, testId }: EmptyStateProps) {
  return (
    <div
      data-testid={testId}
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[rgba(243,240,233,0.12)] bg-[#17191F]/60 px-6 py-10 text-center"
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[rgba(243,240,233,0.1)] bg-[#20232B] text-[#DDB77A]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#F3F0E9]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#9599A5]">{description}</p>
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[rgba(243,240,233,0.14)] bg-[#17191F] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="confirm-dialog-title" className="text-base font-semibold text-[#F3F0E9]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#9599A5]">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-3.5 py-1.5 text-xs font-medium text-[#F3F0E9] hover:border-[rgba(243,240,233,0.28)]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              destructive
                ? 'bg-[#E47878] text-[#0D0E12] hover:bg-[#eb8f8f]'
                : 'bg-[#DDB77A] text-[#0D0E12] hover:bg-[#e7c792]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface StudioSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  displayValue?: string;
  onChange: (value: number) => void;
  testId?: string;
}

export function StudioSlider({
  label,
  value,
  min,
  max,
  step = 0.01,
  displayValue,
  onChange,
  testId,
}: StudioSliderProps) {
  return (
    <label className="block space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#9599A5]">{label}</span>
        <span className="font-mono text-[#F3F0E9]">{displayValue ?? value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        data-testid={testId}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider w-full"
      />
    </label>
  );
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'success' | 'warning' | 'error';
}

export function ToastHost({
  toasts,
  onDismiss,
}: {
  toasts: readonly ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-20 z-50 flex flex-col gap-2 md:bottom-5"
    >
      {toasts.map((t) => {
        const accent =
          t.tone === 'error'
            ? 'border-[#E47878]/40 text-[#f3b6b6]'
            : t.tone === 'warning'
              ? 'border-[#E9A36B]/40 text-[#f2cfa8]'
              : t.tone === 'success'
                ? 'border-[#72D9C2]/40 text-[#b7efe2]'
                : 'border-[rgba(243,240,233,0.14)] text-[#F3F0E9]';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-3 rounded-xl border bg-[#17191F]/95 px-3.5 py-2 text-xs shadow-xl backdrop-blur-md ${accent}`}
          >
            <span>{t.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="text-[#9599A5] hover:text-[#F3F0E9]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
