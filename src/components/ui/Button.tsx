import React from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'teal' | 'amber';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-[#0b3b6e] text-white border-[#0b3b6e] hover:bg-[#082e57] dark:bg-blue-600 dark:border-blue-600 dark:hover:bg-blue-500 shadow-xs',
  secondary:
    'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] shadow-xs',
  danger:
    'bg-rose-600 text-white border-rose-600 hover:bg-rose-700 shadow-xs',
  ghost:
    'bg-transparent text-[var(--text-secondary)] border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
  teal:
    'bg-teal-700 text-white border-teal-700 hover:bg-teal-800 shadow-xs',
  amber:
    'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-700'
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-[13px] gap-2 rounded-lg',
  lg: 'h-11 px-4 text-sm gap-2 rounded-xl'
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center border font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b3b6e] disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
