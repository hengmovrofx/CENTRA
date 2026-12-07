import { Calendar, CheckSquare, Inbox, LayoutGrid, Menu } from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import { NavSection } from '../../types/lifeos';

interface MobileTabBarProps {
  onOpenMore: () => void;
}

const MOBILE_TABS: { id: NavSection; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'inbox', label: 'Inbox', icon: Inbox },
];

export function MobileTabBar({ onOpenMore }: MobileTabBarProps) {
  const { activeSection, setActiveSection } = useLifeOS();
  const isMoreSection = !MOBILE_TABS.some((t) => t.id === activeSection);

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-[52px] bg-[#F5F5F7]/88 dark:bg-[#1C1C1E]/90 backdrop-blur-xl border-t border-[var(--border-subtle)] px-2 flex items-center justify-around"
    >
      {MOBILE_TABS.map((tab) => {
        const Icon = tab.icon;
        const active = activeSection === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSection(tab.id)}
            className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] py-1 rounded-lg transition-colors cursor-pointer ${
              active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span className="text-[10px] font-medium leading-none">{tab.label}</span>
          </button>
        );
      })}

      <button
        type="button"
        onClick={onOpenMore}
        className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] py-1 rounded-lg transition-colors cursor-pointer ${
          isMoreSection ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
        }`}
      >
        <Menu className="w-4 h-4" />
        <span className="text-[10px] font-medium leading-none">More</span>
      </button>
    </nav>
  );
}
