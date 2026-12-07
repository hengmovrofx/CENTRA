import React from 'react';

interface PageHeaderProps {
  title: string;
  meta?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, meta, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[24px] sm:text-[26px] font-display font-medium tracking-[-0.02em] leading-tight text-[var(--text-primary)] truncate">
          {title}
        </h1>
        {meta && (
          <p className="text-[13px] text-[var(--text-secondary)] mt-1">{meta}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
}
