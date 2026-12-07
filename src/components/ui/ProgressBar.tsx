interface ProgressBarProps {
  value: number; // 0 - 100
  tone?: 'default' | 'warning' | 'danger' | 'success';
  heightClass?: string;
}

export function ProgressBar({
  value,
  tone = 'default',
  heightClass = 'h-1.5',
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));

  const barColors = {
    default: 'bg-[var(--accent)]',
    success: 'bg-emerald-600 dark:bg-emerald-500',
    warning: 'bg-amber-600 dark:bg-amber-500',
    danger: 'bg-red-600 dark:bg-red-500',
  };

  return (
    <div
      className={`w-full ${heightClass} rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full transition-all duration-300 ${barColors[tone]}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
