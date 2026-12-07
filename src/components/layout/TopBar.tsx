import { Menu, Moon, Plus, Sun } from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import { NAV_ITEMS } from './Sidebar';
import { Button } from '../ui/Button';

interface TopBarProps {
  onOpenMobileNav: () => void;
}

export function TopBar({ onOpenMobileNav }: TopBarProps) {
  const { state, activeSection, toggleTheme, setQuickCaptureOpen } = useLifeOS();
  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection);
  const isDark = state.preferences.theme === 'dark';

  return (
    <header className="h-[52px] lg:h-14 sticky top-0 z-20 bg-[#F5F5F7]/82 dark:bg-[#1C1C1E]/84 backdrop-blur-xl border-b border-[var(--border-subtle)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 transition-colors duration-150">
      {/* Left: mobile menu trigger + current page title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <Menu className="w-4.5 h-4.5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-medium text-[15px] text-[var(--text-primary)] truncate">
            {currentNav?.label ?? 'Overview'}
          </span>
        </div>
      </div>

      {/* Right: Theme switch + Quick Capture action */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="p-2 rounded-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <Button
          size="sm"
          onClick={() => setQuickCaptureOpen(true)}
          className="gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Quick Capture</span>
        </Button>
      </div>
    </header>
  );
}
