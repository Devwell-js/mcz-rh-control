import React from 'react';

const controlBase =
  'w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[#0b3b6e] focus:outline-none focus:ring-3 focus:ring-[#0b3b6e]/15 dark:focus:border-blue-500 dark:focus:ring-blue-500/20 disabled:opacity-60 disabled:bg-[var(--bg-subtle)]';

export function Field({
  label,
  hint,
  error,
  htmlFor,
  className = '',
  children
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="text-xs font-semibold text-[var(--text-secondary)]">
        {label}
      </label>
      {children}
      {hint && !error && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
      {error && <span className="text-[11px] font-medium text-rose-600">{error}</span>}
    </div>
  );
}

export function Input({
  className = '',
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${controlBase} ${className}`} {...rest} />;
}

export function Select({
  className = '',
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${controlBase} ${className}`} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({
  className = '',
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} className={`${controlBase} min-h-[76px] resize-y ${className}`} {...rest} />;
}
