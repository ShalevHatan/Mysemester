import type { ComponentProps } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'glass' | 'danger' | 'dangerGhost';

const BASE =
  'pressable inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 font-medium disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

// Opaque fills, since a button may sit inside a card. `glass` is for the frame only (page header,
// sidebar strip), over the canvas or the frame material, never inside a card.
// One main action (`primary`), one plain one (`secondary`, or `ghost` beside it), and one dangerous
// one: `danger` is the press that deletes or disconnects, `dangerGhost` the quiet button that leads to it.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-strong',
  secondary: 'on-light border border-control-border bg-white text-foreground hover:bg-fill',
  ghost: 'bg-transparent text-accent hover:bg-fill',
  danger: 'bg-danger text-on-accent hover:opacity-90',
  dangerGhost: 'bg-transparent text-danger hover:bg-danger-bg',
  glass:
    'border border-[color:var(--glass-control-border)] bg-[var(--glass-control)] text-foreground shadow-[inset_0_1px_0_var(--glass-highlight),0_4px_12px_rgba(16,60,80,0.1)] backdrop-blur-xl hover:bg-[var(--glass-fill-strong)]',
};

/** Classes for a link or a native control that should look like a Button. */
export function buttonClasses(variant: ButtonVariant = 'secondary', className = '') {
  return `${BASE} ${VARIANTS[variant]} ${className}`.trim();
}

export type ButtonProps = ComponentProps<'button'> & { variant?: ButtonVariant };

/** A 44px-high button. Defaults to type="button" so it never submits a form by accident. */
export function Button({ variant = 'secondary', type = 'button', className = '', ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses(variant, className)} {...props} />;
}
