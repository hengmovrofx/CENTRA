import React from 'react';

interface SurfaceProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingMap = {
  none: '',
  sm: 'p-4 sm:p-5',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export function Surface({ children, className = '', padding = 'md' }: SurfaceProps) {
  return (
    <div
      className={`bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl shadow-[var(--shadow-surface)] transition-colors duration-150 ${paddingMap[padding]} ${className}`}
    >
      {children}
    </div>
  );
}
