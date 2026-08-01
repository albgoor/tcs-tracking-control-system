import { Search, AlertCircle, RefreshCw, X } from 'lucide-react';
import { cn } from '@/utils/cn';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { useCallback, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  useBodyScrollLock,
  useEscapeKey,
  useFocusTrap,
} from '@/components/overlays/useOverlayA11y';

export type OverlaySize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

const dialogSizeClass: Record<OverlaySize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-5xl',
  full: 'max-w-[min(96vw,72rem)] h-[min(92vh,56rem)]',
};

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4 sm:mb-9 sm:gap-6">
      <div className="min-w-0">
        <div className="mb-3 h-1 w-10 rounded-full bg-(--accent)" />
        <h1 className="text-2xl font-extrabold tracking-[-0.045em] sm:text-[2rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2.5 max-w-3xl text-sm font-medium leading-6 text-(--text-muted)">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-lg)] border border-(--border-soft) bg-(--surface) p-5',
        'shadow-(--shadow-card) transition duration-300 hover:-translate-y-0.5 hover:border-(--border) hover:shadow-(--shadow-card-hover)',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function FormPanel({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <Card className={cn('mb-7 p-5 sm:p-7', className)}>
      {title ? (
        <div className="mb-5 flex items-center gap-3 text-base font-extrabold sm:text-lg">
          <span className="h-6 w-1 rounded-full bg-(--accent)" />
          {title}
        </div>
      ) : null}
      {children}
    </Card>
  );
}

export function Button({
  className,
  variant = 'primary',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
}) {
  return (
    <button
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-[13px] font-bold',
        'shadow-(--shadow-xs) transition duration-200 disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' &&
          'bg-(--accent) text-white shadow-lg shadow-orange-500/15 hover:-translate-y-0.5 hover:bg-(--accent-hover)',
        variant === 'secondary' &&
          'border border-(--border) bg-(--surface) hover:-translate-y-0.5 hover:border-(--accent) hover:text-(--accent)',
        variant === 'danger' &&
          'bg-(--danger) text-white hover:-translate-y-0.5 hover:brightness-95',
        variant === 'ghost' &&
          'shadow-none hover:bg-(--surface-muted) hover:text-(--accent)',
        className,
      )}
      {...props}
    />
  );
}

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-11 w-full rounded-xl border border-(--border) bg-(--input-bg) px-3.5 text-sm font-medium',
        'text-(--text) outline-none transition placeholder:text-(--text-subtle)',
        'focus:border-(--accent) focus:ring-4 focus:ring-(--focus-ring)',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'min-h-28 w-full resize-y rounded-xl border border-(--border) bg-(--input-bg) px-3.5 py-3 text-sm font-medium',
        'text-(--text) outline-none transition placeholder:text-(--text-subtle)',
        'focus:border-(--accent) focus:ring-4 focus:ring-(--focus-ring)',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-11 w-full rounded-xl border border-(--border) bg-(--input-bg) px-3.5 text-sm font-medium',
        'text-(--text) outline-none transition focus:border-(--accent) focus:ring-4 focus:ring-(--focus-ring)',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Label({
  children,
  htmlFor,
  className,
}: {
  children: ReactNode;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        'mb-2 block text-sm font-semibold text-(--text-muted)',
        className,
      )}
    >
      {children}
    </label>
  );
}

export function Field({
  label,
  children,
  error,
  htmlFor,
  hint,
}: {
  label: string;
  children: ReactNode;
  error?: string;
  htmlFor?: string;
  hint?: string;
}) {
  const autoId = useId();
  const id = htmlFor ?? autoId;
  return (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <div className="[&_input]:w-full [&_select]:w-full [&_textarea]:w-full">
        {typeof children === 'object' &&
        children !== null &&
        'props' in (children as object)
          ? // Clone is avoided; callers should pass htmlFor / id. Fall through.
            children
          : children}
      </div>
      {hint && !error ? (
        <p className="mt-1.5 text-xs text-(--text-subtle)">{hint}</p>
      ) : null}
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-(--danger)" role="alert">
          {error}
        </p>
      ) : null}
      <span className="sr-only" data-field-id={id} />
    </div>
  );
}

/** Accessible field that wires id to a single control via render prop. */
export function FieldControl({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && !error ? (
        <p className="mt-1.5 text-xs text-(--text-subtle)">{hint}</p>
      ) : null}
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-(--danger)" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Badge({
  children,
  tone = 'default',
}: {
  children: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'info';
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold',
        tone === 'default' &&
          'border-(--border) bg-(--surface-muted) text-(--text-muted)',
        tone === 'success' &&
          'border-[color-mix(in_srgb,var(--success)_25%,transparent)] bg-(--success-soft) text-(--success)',
        tone === 'warning' &&
          'border-[color-mix(in_srgb,var(--warning)_25%,transparent)] bg-(--warning-soft) text-(--warning)',
        tone === 'danger' &&
          'border-[color-mix(in_srgb,var(--danger)_25%,transparent)] bg-(--danger-soft) text-(--danger)',
        tone === 'info' &&
          'border-[color-mix(in_srgb,var(--info)_25%,transparent)] bg-(--info-soft) text-(--info)',
      )}
    >
      {children}
    </span>
  );
}

export function IconAvatar({
  children,
  tone = 'accent',
  className,
  size = 'md',
}: {
  children: ReactNode;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'cyan' | 'rose';
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const tones: Record<string, string> = {
    accent: 'bg-(--accent-soft) text-(--accent)',
    success: 'bg-(--success-soft) text-(--success)',
    warning: 'bg-(--warning-soft) text-(--warning)',
    danger: 'bg-(--danger-soft) text-(--danger)',
    info: 'bg-(--info-soft) text-(--info)',
    violet: 'bg-(--info-soft) text-(--info)',
    cyan: 'bg-(--accent-soft) text-(--accent)',
    rose: 'bg-(--danger-soft) text-(--danger)',
  };
  return (
    <div
      className={cn(
        'grid shrink-0 place-items-center rounded-2xl ring-1 ring-inset ring-current/10',
        size === 'sm' && 'h-9 w-9',
        size === 'md' && 'h-11 w-11',
        size === 'lg' && 'h-12 w-12',
        tones[tone],
        className,
      )}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  context,
  icon,
  tone = 'accent',
}: {
  label: string;
  value: ReactNode;
  context?: string;
  icon?: ReactNode;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'cyan' | 'rose';
}) {
  return (
    <Card className="group relative overflow-hidden p-5 sm:p-6">
      <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-(--accent) via-(--accent-strong) to-transparent opacity-80" />
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-[0.08em] text-(--text-muted)">
            {label}
          </div>
          <div className="mt-3 text-3xl font-extrabold tracking-[-0.055em] sm:text-4xl">
            {value}
          </div>
        </div>
        {icon ? (
          <IconAvatar
            tone={tone}
            size="lg"
            className="transition group-hover:scale-105"
          >
            {icon}
          </IconAvatar>
        ) : null}
      </div>
      {context ? (
        <div className="mt-5 border-t border-(--border-soft) pt-3 text-xs font-medium text-(--text-muted)">
          {context}
        </div>
      ) : null}
    </Card>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('relative mb-5 max-w-xl', className)}>
      <Search
        className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-(--text-subtle)"
        size={17}
        aria-hidden="true"
      />
      <Input
        id={id}
        className="ps-11"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  );
}

export function TableShell({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-(--border-soft) bg-(--surface) shadow-(--shadow-card)">
      <table className="min-w-full text-start text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <th
      className={cn(
        'border-b border-(--border-soft) bg-(--surface-muted) px-4 py-3.5 text-start text-[10px] font-extrabold uppercase tracking-[0.12em] text-(--text-muted) sm:px-5 sm:py-4',
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <td
      className={cn(
        'border-b border-(--border-soft) px-4 py-3.5 text-start align-middle font-medium sm:px-5 sm:py-4',
        className,
      )}
    >
      {children}
    </td>
  );
}

export function Tr({
  children,
  className,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <tr
      className={cn(
        'transition-colors hover:bg-(--accent-soft)/45',
        onClick ? 'cursor-pointer' : '',
        className,
      )}
      onClick={onClick}
    >
      {children}
    </tr>
  );
}

export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-dashed border-(--border) bg-(--surface) px-6 py-14 text-center shadow-(--shadow-xs) sm:py-16">
      <div className="mx-auto mb-4 h-1 w-12 rounded-full bg-(--accent)" />
      <p className="font-medium text-(--text-muted)">{message}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-2xl bg-(--surface-muted)',
        className,
      )}
    />
  );
}

export function LoadingState({
  rows = 3,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={cn('space-y-3', className)} aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel = 'Retry',
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      className="rounded-2xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-(--danger-soft) px-6 py-10 text-center"
      role="alert"
    >
      <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-(--surface) text-(--danger)">
        <AlertCircle size={22} aria-hidden="true" />
      </div>
      <p className="font-semibold text-(--text)">{message}</p>
      {onRetry ? (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          <RefreshCw size={16} />
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function Dialog({
  open,
  title,
  description,
  children,
  onClose,
  footer,
  size = 'md',
  closeOnBackdrop = true,
}: {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  size?: OverlaySize;
  closeOnBackdrop?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const handleClose = useCallback(() => onClose(), [onClose]);

  useBodyScrollLock(open);
  useFocusTrap(open, panelRef);
  useEscapeKey(open, handleClose);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-50 flex justify-center p-0 sm:p-4',
        size === 'full'
          ? 'items-stretch sm:items-center'
          : 'items-end sm:items-center',
      )}
      role="presentation"
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-(--overlay) backdrop-blur-[2px]"
        onClick={closeOnBackdrop ? handleClose : undefined}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          'relative z-10 flex w-full flex-col rounded-t-[var(--radius-lg)] border border-(--border) bg-(--surface) shadow-(--shadow-card-hover) sm:rounded-[var(--radius-lg)]',
          size === 'full'
            ? 'h-full max-h-none sm:h-[min(92vh,56rem)] sm:max-w-[min(96vw,72rem)]'
            : cn('max-h-[92vh]', dialogSizeClass[size]),
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-(--border-soft) px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-sm text-(--text-muted)">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-(--text-muted) transition hover:bg-(--surface-muted) hover:text-(--text)"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {children}
        </div>
        {footer ? (
          <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-(--border-soft) px-5 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({
  open,
  title,
  description,
  children,
  onClose,
  footer,
  wide,
  size,
}: {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  /** @deprecated prefer size */
  wide?: boolean;
  size?: 'md' | 'lg' | 'xl' | 'full';
}) {
  const panelRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const descId = useId();
  const handleClose = useCallback(() => onClose(), [onClose]);
  const resolved = size ?? (wide ? 'lg' : 'md');

  useBodyScrollLock(open);
  useFocusTrap(open, panelRef);
  useEscapeKey(open, handleClose);

  if (!open || typeof document === 'undefined') return null;

  const widthClass =
    resolved === 'full'
      ? 'max-w-none w-full sm:max-w-[min(96vw,48rem)]'
      : resolved === 'xl'
        ? 'max-w-none w-full sm:max-w-[min(92vw,42rem)]'
        : resolved === 'lg'
          ? 'max-w-none w-full sm:max-w-xl md:max-w-2xl'
          : 'max-w-none w-full sm:max-w-md md:max-w-lg';

  return createPortal(
    <div className="fixed inset-0 z-50" role="presentation">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-(--overlay) backdrop-blur-[2px]"
        onClick={handleClose}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          'absolute inset-y-0 end-0 flex flex-col border-s border-(--border) bg-(--surface) shadow-(--shadow-card-hover)',
          'inset-x-0 sm:inset-x-auto',
          widthClass,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-(--border-soft) px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-sm text-(--text-muted)">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-(--text-muted) transition hover:bg-(--surface-muted) hover:text-(--text)"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-(--border-soft) px-5 py-4">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>,
    document.body,
  );
}

export function SectionTitle({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-black">{title}</h2>
      {action}
    </div>
  );
}
