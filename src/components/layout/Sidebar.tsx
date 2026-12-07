import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutGrid,
  GraduationCap,
  CheckSquare,
  Calendar,
  Wallet,
  FolderKanban,
  Inbox,
  Repeat,
  Bot,
  Settings,
  X,
} from 'lucide-react';
import { NavSection } from '../../types/lifeos';
import { useLifeOS } from '../../context/LifeOSContext';

export interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Workspace' | 'Personal' | 'System';
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid, group: 'Workspace' },
  { id: 'academic', label: 'Academic Hub', icon: GraduationCap, group: 'Workspace' },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, group: 'Workspace' },
  { id: 'calendar', label: 'Calendar', icon: Calendar, group: 'Workspace' },
  { id: 'finance', label: 'Finance', icon: Wallet, group: 'Workspace' },
  { id: 'projects', label: 'Personal Projects', icon: FolderKanban, group: 'Workspace' },
  { id: 'inbox', label: 'Universal Inbox', icon: Inbox, group: 'Personal' },
  { id: 'habits', label: 'Habits', icon: Repeat, group: 'Personal' },
  { id: 'assistant', label: 'AI Assistant', icon: Bot, group: 'Personal' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'System' },
];

const GROUPS: NavItemConfig['group'][] = ['Workspace', 'Personal', 'System'];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const { state, activeSection, setActiveSection } = useLifeOS();
  const [avatarFailed, setAvatarFailed] = useState(false);

  const pendingTasksCount = state.tasks.filter((t) => !t.completed).length;
  const unorganizedInboxCount = state.inbox.filter((i) => i.status === 'unorganized').length;
  const activeProjectsCount = state.projects.filter((p) => p.status === 'Active').length;

  const getBadgeCount = (id: NavSection): number | null => {
    if (id === 'tasks' && pendingTasksCount > 0) return pendingTasksCount;
    if (id === 'inbox' && unorganizedInboxCount > 0) return unorganizedInboxCount;
    if (id === 'projects' && activeProjectsCount > 0) return activeProjectsCount;
    return null;
  };

  const handleSelect = (id: NavSection) => {
    setActiveSection(id);
    onCloseMobile();
  };

  const initials = state.preferences.displayName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navContent = (
    <div className="flex flex-col h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] select-none transition-colors duration-150">
      {/* Typographic CENTRA wordmark */}
      <div className="h-[52px] lg:h-14 px-5 flex items-center justify-between border-b border-[var(--border-subtle)] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('overview')}
          className="text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 rounded-lg px-1 -ml-1 py-0.5"
        >
          <span className="font-display font-medium text-[14px] tracking-[0.18em] text-[var(--text-primary)] whitespace-nowrap">
            CENTRA
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grouped navigation */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {GROUPS.map((group) => (
          <div key={group}>
            <div className="px-3 mb-1.5 text-[11px] font-medium text-[var(--text-secondary)] tracking-wide">
              {group}
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                const count = getBadgeCount(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-[10px] text-[13.5px] transition-all duration-150 cursor-pointer min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                        : 'text-[var(--text-secondary)] font-normal hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {count !== null && (
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          active
                            ? 'text-[var(--accent)] font-medium'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Minimal Profile Footer */}
      <div className="p-3 border-t border-[var(--border-subtle)] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('settings')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] hover:bg-[var(--bg-hover)] transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
        >
          {!avatarFailed ? (
            <img
              src="/src/assets/images/avatar_personal_os_1796575824194.jpg"
              alt={state.preferences.displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-7 h-7 rounded-full object-cover border border-[var(--border-subtle)] shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center text-[11px] font-medium shrink-0">
              {initials}
            </div>
          )}
          <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
            {state.preferences.displayName}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-60 shrink-0 h-screen sticky top-0">{navContent}</aside>

      <AnimatePresence>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-black/30 dark:bg-black/55 backdrop-blur-xs"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-72 max-w-[82vw] h-full z-10 shadow-2xl"
            >
              {navContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
