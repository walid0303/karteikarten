/** Wiederverwendbare UI-Bausteine des Designsystems. */
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { goBack } from '../../hooks/useRoute';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent shadow-card active:opacity-85',
  secondary: 'bg-surface-2 text-fg active:bg-line',
  ghost: 'bg-transparent text-accent active:bg-surface-2',
  danger: 'bg-again/10 text-again active:bg-again/20',
};

export function Button({
  variant = 'primary',
  icon,
  block = false,
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  icon?: IconName;
  block?: boolean;
  size?: 'md' | 'lg';
}) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 font-semibold transition-[opacity,background-color,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${
        size === 'lg' ? 'min-h-14 text-[17px]' : 'text-[15px]'
      } ${block ? 'w-full' : ''} ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} size={20} />}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-11 items-center justify-center rounded-full text-fg transition-colors active:bg-surface-2 disabled:opacity-30 ${className}`}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl bg-surface p-4 shadow-card ${className}`}>{children}</div>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {action}
    </div>
  );
}

/** Kopfzeile einer Seite mit optionalem Zurück-Button und Aktionen. */
export function PageHeader({
  title,
  back,
  actions,
  subtitle,
}: {
  title: string;
  back?: string;
  actions?: ReactNode;
  subtitle?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 -mx-4 mb-2 bg-bg/90 px-4 pt-safe backdrop-blur-md">
      <div className="flex min-h-14 items-center gap-1">
        {back && (
          <IconButton icon="back" label="Zurück" className="-ml-3" onClick={() => goBack(back)} />
        )}
        <div className="min-w-0 flex-1">
          <h1
            className={`truncate font-bold tracking-tight ${back ? 'text-xl' : 'text-[28px] leading-tight'}`}
          >
            {title}
          </h1>
          {subtitle && <div className="truncate text-sm text-muted">{subtitle}</div>}
        </div>
        {actions && <div className="-mr-2 flex items-center gap-1">{actions}</div>}
      </div>
    </header>
  );
}

/** Listenzeile mit Mindesthöhe 44 px. */
export function ListRow({
  children,
  onClick,
  right,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  right?: ReactNode;
  className?: string;
}) {
  const content = (
    <>
      <div className="min-w-0 flex-1">{children}</div>
      {right}
    </>
  );
  const cls = `flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left ${className}`;
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={`${cls} transition-colors active:bg-surface-2`}
    >
      {content}
    </button>
  ) : (
    <div className={cls}>{content}</div>
  );
}

export function ListGroup({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`divide-y divide-line overflow-hidden rounded-3xl bg-surface shadow-card ${className}`}
    >
      {children}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-11 w-14 shrink-0 items-center"
    >
      <span
        className={`absolute inset-x-0 h-8 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line'}`}
      />
      <span
        className={`absolute size-7 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[26px]' : 'translate-x-[2px]'}`}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-2xl bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-xl px-2 text-[14px] font-semibold transition-colors ${
            value === o.value ? 'bg-surface text-fg shadow-card' : 'text-muted'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  autoFocus = false,
  dir,
  rows = 3,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  autoFocus?: boolean;
  dir?: 'auto' | 'rtl' | 'ltr';
  rows?: number;
  inputRef?: React.Ref<HTMLTextAreaElement & HTMLInputElement>;
}) {
  const id = useId();
  const cls =
    'w-full rounded-2xl border border-line bg-surface px-4 py-3 text-fg outline-none placeholder:text-muted focus:border-accent';
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1.5 block px-1 text-sm font-medium text-muted">{label}</span>
      {multiline ? (
        <textarea
          id={id}
          ref={inputRef}
          dir={dir ?? 'auto'}
          rows={rows}
          className={`${cls} resize-y leading-relaxed`}
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          ref={inputRef}
          dir={dir ?? 'auto'}
          className={`${cls} min-h-12`}
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}

/** Modales Bottom-Sheet (iOS-artig). */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="anim-fade absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={ref}
        tabIndex={-1}
        className="anim-sheet relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-bg px-4 pb-safe outline-none sm:rounded-[28px]"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between bg-bg pb-2 pt-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <IconButton icon="x" label="Schließen" onClick={onClose} className="-mr-2" />
        </div>
        <div className="pb-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmSheet({
  open,
  title,
  message,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="mb-5 text-[15px] leading-relaxed text-muted">{message}</div>
      <div className="flex flex-col gap-2">
        <Button variant={danger ? 'danger' : 'primary'} block size="lg" onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" block size="lg" onClick={onClose}>
          Abbrechen
        </Button>
      </div>
    </Sheet>
  );
}

export function CountPill({
  value,
  tone,
  label,
}: {
  value: number;
  tone: 'new' | 'learn' | 'due';
  label: string;
}) {
  const color = { new: 'text-new', learn: 'text-learn', due: 'text-due' }[tone];
  return (
    <span
      className={`tabular-nums font-semibold ${value ? color : 'text-muted/60'}`}
      title={label}
      aria-label={`${value} ${label}`}
    >
      {value}
      <span className="ml-0.5 text-[11px] font-medium">{label}</span>
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-4 flex size-16 items-center justify-center rounded-3xl bg-accent-soft text-accent">
        <Icon name={icon} size={30} />
      </div>
      <h3 className="mb-1 text-lg font-bold">{title}</h3>
      {children && <div className="text-[15px] leading-relaxed text-muted">{children}</div>}
    </div>
  );
}

export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div
      className={`h-2 overflow-hidden rounded-full bg-surface-2 ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
    >
      <div
        className="h-full rounded-full bg-accent transition-[width] duration-300"
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
      />
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="rounded-3xl bg-surface p-4 shadow-card">
      <div className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
        {icon && <Icon name={icon} size={16} />}
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}
