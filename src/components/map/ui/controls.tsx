'use client';

// Form controls for the map config editor, in the club letterhead style:
// paper and ink, hairline rules, sharp corners, one gold accent.

import { useId, useState, type KeyboardEvent, type MouseEventHandler, type ReactNode, type Ref } from 'react';
import { Check } from 'lucide-react';

const HEX_RE = /^#[0-9a-f]{6}$/i;

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-950';

function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

// Number of decimals implied by a slider step (0.05 -> 2, 0.5 -> 1, 1 -> 0).
function decimalsForStep(step: number) {
  if (step >= 1) return 0;
  return Math.max(0, Math.ceil(-Math.log10(step) - 1e-9));
}

/* ---------- Slider ---------- */

export type SliderProps = {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
};

export function Slider({ label, min, max, step, value, onChange, format }: SliderProps) {
  const id = useId();
  const readout = format ? format(value) : value.toFixed(decimalsForStep(step));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-xs font-medium text-navy-950">
          {label}
        </label>
        <output htmlFor={id} className="text-xs tabular-nums text-navy-950/60">
          {readout}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn('mt-1 block h-6 w-full cursor-pointer rounded-none accent-navy-950', FOCUS_RING)}
      />
    </div>
  );
}

/* ---------- ColorField ---------- */

export type ColorFieldProps = {
  label: string;
  value: string;
  onChange: (hex: string) => void;
};

export function ColorField({ label, value, onChange }: ColorFieldProps) {
  const id = useId();
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);

  // Keep the typed text in step with the committed value without an effect.
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
  }

  const commit = (raw: string) => {
    const next = raw.trim().toLowerCase();
    if (HEX_RE.test(next)) {
      if (next !== value.toLowerCase()) onChange(next);
      setText(next);
      return true;
    }
    return false;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!commit(text)) setText(value);
    } else if (e.key === 'Escape') {
      setText(value);
    }
  };

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-navy-950">
        {label}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} colour picker`}
          value={HEX_RE.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            'h-9 w-9 shrink-0 cursor-pointer rounded-none border border-navy-950/30 bg-sand-50 p-0',
            '[&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:border-0 [&::-moz-color-swatch]:border-0',
            FOCUS_RING
          )}
        />
        <input
          id={id}
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (!commit(text)) setText(value);
          }}
          onKeyDown={onKeyDown}
          className={cn(
            'h-9 w-full min-w-0 rounded-none border border-navy-950/30 bg-sand-50 px-2 font-mono text-xs text-navy-950 tabular-nums',
            'hover:border-navy-950 focus:border-navy-950 focus:outline-none',
            FOCUS_RING
          )}
        />
      </div>
    </div>
  );
}

/* ---------- Toggle ---------- */

export type ToggleProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
};

export function Toggle({ label, checked, onChange, hint }: ToggleProps) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-9 cursor-pointer items-start gap-2.5 py-1">
      <span className="relative mt-px flex h-4 w-4 shrink-0 items-center justify-center">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className={cn(
            'peer h-4 w-4 cursor-pointer appearance-none rounded-none border border-navy-950/40 bg-sand-50',
            'checked:border-navy-950 checked:bg-navy-950 hover:border-navy-950',
            FOCUS_RING
          )}
        />
        <Check
          size={14}
          strokeWidth={1.5}
          aria-hidden
          className="pointer-events-none absolute text-sand-50 opacity-0 peer-checked:opacity-100"
        />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-navy-950">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-snug text-navy-950/60">{hint}</span>}
      </span>
    </label>
  );
}

/* ---------- SegmentedControl ---------- */

export type SegmentedOption<T extends string> = { value: T; label: string };

export type SegmentedControlProps<T extends string> = {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
};

export function SegmentedControl<T extends string>({ options, value, onChange, label }: SegmentedControlProps<T>) {
  return (
    <div>
      {label && <span className="mb-1 block text-xs font-medium text-navy-950">{label}</span>}
      <div role="group" aria-label={label} className="flex border border-navy-950/30">
        {options.map((opt, i) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={cn(
                'h-9 min-w-0 flex-1 cursor-pointer rounded-none px-2 text-xs font-medium transition-colors',
                i > 0 && 'border-l border-navy-950/30',
                active ? 'bg-navy-950 text-sand-50' : 'text-navy-950 hover:bg-sand-100',
                FOCUS_RING
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Button ---------- */

// 'accent' is the gold Save button; everything else is ink on paper.
export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost' | 'accent' | 'onDark';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export type ButtonProps = {
  variant: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  children?: ReactNode;
  disabled?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  title?: string;
  'aria-label'?: string;
  'aria-pressed'?: boolean;
  // so callers can return focus to the button after closing a dialog
  buttonRef?: Ref<HTMLButtonElement>;
};

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'bg-navy-950 text-sand-50 enabled:hover:bg-navy-800',
  secondary: 'border border-navy-950/30 text-navy-950 enabled:hover:border-navy-950',
  destructive: 'border border-red-800/40 text-red-900 enabled:hover:border-red-800',
  ghost: 'text-navy-950 enabled:hover:bg-sand-100',
  accent: 'bg-gold-400 text-navy-950 enabled:hover:bg-gold-400/85',
  // hairline button for the map's dark chrome
  onDark: 'border border-sand-50/30 text-sand-50 enabled:hover:border-sand-50/70',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-4 text-sm',
  icon: 'h-9 w-9 p-0 text-xs',
};

export function Button({
  variant,
  size = 'sm',
  icon,
  children,
  disabled,
  onClick,
  type = 'button',
  className,
  title,
  'aria-label': ariaLabel,
  'aria-pressed': ariaPressed,
  buttonRef,
}: ButtonProps) {
  return (
    <button
      ref={buttonRef}
      type={type}
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-none font-medium transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-40',
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        FOCUS_RING,
        className
      )}
    >
      {icon && <span className="flex shrink-0 items-center">{icon}</span>}
      {children}
    </button>
  );
}

/* ---------- Field ---------- */

export type FieldProps = {
  label: string;
  hint?: string;
  children: ReactNode;
};

export function Field({ label, hint, children }: FieldProps) {
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-navy-950">{label}</span>
      {children}
      {hint && <p className="mt-1 text-xs leading-snug text-navy-950/60">{hint}</p>}
    </div>
  );
}

/* ---------- Section ---------- */

export type SectionProps = {
  title: string;
  description?: string;
  children: ReactNode;
};

export function Section({ title, description, children }: SectionProps) {
  return (
    <section className="border-t border-navy-950/15 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-semibold text-navy-950">{title}</h3>
      {description && <p className="mt-0.5 text-xs leading-snug text-navy-950/60">{description}</p>}
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}
