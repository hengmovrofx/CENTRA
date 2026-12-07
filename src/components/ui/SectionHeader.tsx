import React from 'react';

interface SectionHeaderProps {
  title: string;
  action?: React.ReactNode;
  rightText?: string;
}

export function SectionHeader({ title, action, rightText }: SectionHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-4 pb-2.5 border-b border-[var(--border-subtle)]">
      <h2 className="text-[16px] font-display font-medium tracking-[-0.01em] text-[var(--text-primary)]">
        {title}
      </h2>
      {action ? (
        action
      ) : rightText ? (
        <span className="text-[12px] font-mono tabular-nums text-[var(--text-secondary)]">
          {rightText}
        </span>
      ) : null}
    </div>
  );
}
