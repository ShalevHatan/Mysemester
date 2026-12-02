import type { ComponentProps } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

const BASE =
  'pressable inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 font-medium disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

// Opaque fills only: a button may sit inside a material, and translucent never stacks on translucent.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-strong',
  secondary: 'border border-control-border bg-white text-foreground hover:bg-fill',
  ghost: 'bg-transparent text-accent hover:bg-fill',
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
