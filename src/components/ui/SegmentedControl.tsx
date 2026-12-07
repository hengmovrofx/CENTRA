export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (val: T) => void;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      className={`inline-flex items-center gap-0.5 p-1 bg-[var(--bg-sidebar)] dark:bg-[#242426] rounded-[11px] border border-[var(--border-subtle)] overflow-x-auto max-w-full ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-[8px] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              active
                ? 'bg-[var(--bg-surface)] dark:bg-[#38383A] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span className="font-mono text-[11px] tabular-nums opacity-65">{opt.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
