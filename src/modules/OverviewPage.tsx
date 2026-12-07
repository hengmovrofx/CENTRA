import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckSquare,
  FolderKanban,
  Plus,
  Wallet,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { ProgressBar } from '../components/ui/ProgressBar';
import {
  formatCurrency,
  formatFullDate,
  formatShortDate,
  getTimeGreeting,
  isDatePast,
} from '../utils/format';
import { toLocalDateISO } from '../services/seedData';
import {
  buildUnifiedFinancialLedger,
  computeAllCurrencySummaries,
} from '../utils/financeSummary';

export function OverviewPage() {
  const { state, setActiveSection, toggleTask, setQuickCaptureOpen } = useLifeOS();
  const today = toLocalDateISO(new Date());

  const todaySchedule = state.schedule
    .filter((ev) => ev.date === today)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const priorityRank = { high: 0, medium: 1, low: 2 };
  const pendingTasks = state.tasks
    .filter((t) => !t.completed)
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return priorityRank[a.priority] - priorityRank[b.priority];
    });

  const upcomingDeadlines = [
    ...state.projects
      .filter((p) => p.status !== 'Completed')
      .map((p) => ({
        id: `d-proj-${p.id}`,
        title: p.name,
        context: p.area,
        date: p.deadline,
        target: 'projects' as const,
      })),
    ...state.courses.map((c) => ({
      id: `d-crs-${c.id}`,
      title: `${c.code}: ${c.nextDeliverable}`,
      context: 'Academic',
      date: c.nextDueDate,
      target: 'academic' as const,
    })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  const financeSummaries = computeAllCurrencySummaries(
    state.transactions,
    state.allowanceRecords,
    state.budgets,
    today
  );
  const usdSummary = financeSummaries.USD;
  const khrSummary = financeSummaries.KHR;

  const recentLedger = buildUnifiedFinancialLedger(
    state.transactions,
    state.allowanceRecords
  ).slice(0, 4);

  const activeProjects = state.projects
    .filter((p) => p.status === 'Active' || p.status === 'Planning')
    .slice(0, 4);

  const unorganizedInboxCount = state.inbox.filter((i) => i.status === 'unorganized').length;
  const highPriorityCount = pendingTasks.filter((t) => t.priority === 'high').length;
  const dueTodayCount = pendingTasks.filter((t) => t.dueDate === today).length;

  return (
    <div className="space-y-8">
      <PageHeader
        title={getTimeGreeting(state.preferences.displayName)}
        meta={formatFullDate()}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setQuickCaptureOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              <span>Capture</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setActiveSection('tasks')}>
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Tasks</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setActiveSection('finance')}>
              <Wallet className="w-3.5 h-3.5" />
              <span>Finance</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setActiveSection('projects')}>
              <FolderKanban className="w-3.5 h-3.5" />
              <span>Projects</span>
            </Button>
          </>
        }
      />

      {/* Unified Summary Strip */}
      <Surface padding="none">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setActiveSection('finance')}
            className="p-4 sm:p-5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="text-[12px] text-[var(--text-secondary)]">Available Balance</div>
            <div className="mt-1 text-lg font-display font-medium font-mono tabular-nums tracking-tight text-[var(--text-primary)]">
              {formatCurrency(usdSummary.availableBalanceMinor, 'USD')}
            </div>
            <div className="mt-0.5 text-[13px] font-mono tabular-nums text-[var(--text-secondary)]">
              {formatCurrency(khrSummary.availableBalanceMinor, 'KHR')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('finance')}
            className="p-4 sm:p-5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="text-[12px] text-[var(--text-secondary)]">Today&apos;s Spending</div>
            <div className="mt-1 text-lg font-display font-medium font-mono tabular-nums tracking-tight text-[var(--text-primary)]">
              {formatCurrency(usdSummary.todaySpendingMinor, 'USD')}
            </div>
            <div className="mt-0.5 text-[13px] font-mono tabular-nums text-[var(--text-secondary)]">
              {formatCurrency(khrSummary.todaySpendingMinor, 'KHR')}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('tasks')}
            className="p-4 sm:p-5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="text-[12px] text-[var(--text-secondary)]">Pending Tasks</div>
            <div className="mt-1 text-xl font-display font-medium font-mono tabular-nums tracking-tight text-[var(--text-primary)]">
              {pendingTasks.length}
            </div>
            {(highPriorityCount > 0 || dueTodayCount > 0) && (
              <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                {[
                  highPriorityCount > 0 ? `${highPriorityCount} high` : '',
                  dueTodayCount > 0 ? `${dueTodayCount} today` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('inbox')}
            className="p-4 sm:p-5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="text-[12px] text-[var(--text-secondary)]">Inbox</div>
            <div className="mt-1 text-xl font-display font-medium font-mono tabular-nums tracking-tight text-[var(--text-primary)]">
              {unorganizedInboxCount}
            </div>
          </button>
        </div>
      </Surface>

      {/* Main Two-Column Workspace — Clean Hairline Lists on Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 columns: Pending Tasks + Personal Project Progress */}
        <div className="lg:col-span-7 space-y-8">
          <section>
            <SectionHeader
              title="Pending Tasks"
              action={
                <button
                  type="button"
                  onClick={() => setActiveSection('tasks')}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  <span>All Tasks</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            {pendingTasks.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--text-secondary)]">
                No pending tasks.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {pendingTasks.slice(0, 5).map((task) => {
                  const overdue = isDatePast(task.dueDate);
                  return (
                    <li
                      key={task.id}
                      className="py-3 flex items-start gap-3.5 group"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTask(task.id)}
                        aria-label={`Mark "${task.title}" completed`}
                        className="mt-0.5 w-[18px] h-[18px] rounded-full border-[1.5px] border-[var(--text-tertiary)] hover:border-[var(--accent)] flex items-center justify-center shrink-0 transition-all cursor-pointer active:scale-90"
                      >
                        {task.completed && <Check className="w-3 h-3" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-normal text-[var(--text-primary)] leading-snug">
                          {task.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[12px] text-[var(--text-secondary)]">
                          {task.priority === 'high' && (
                            <>
                              <span className="text-amber-600 dark:text-amber-400">High</span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>{task.category}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-mono tabular-nums ${
                              overdue ? 'text-red-600 dark:text-red-400' : ''
                            }`}
                          >
                            {overdue ? `Overdue · ${formatShortDate(task.dueDate)}` : formatShortDate(task.dueDate)}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section>
            <SectionHeader
              title="Project Progress"
              action={
                <button
                  type="button"
                  onClick={() => setActiveSection('projects')}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  <span>All Projects</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            {activeProjects.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--text-secondary)]">
                No active projects.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {activeProjects.map((proj) => {
                  const linkedTasks = state.tasks.filter((t) => t.projectId === proj.id);
                  const computedProgress =
                    linkedTasks.length > 0
                      ? Math.round(
                          (linkedTasks.filter((t) => t.completed).length / linkedTasks.length) * 100
                        )
                      : proj.progress;
                  return (
                    <div key={proj.id} className="py-3.5 space-y-2">
                      <div className="flex items-baseline justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-[14px] font-normal text-[var(--text-primary)] truncate">
                            {proj.name}
                          </div>
                          <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                            {proj.area} · {formatShortDate(proj.deadline)}
                          </div>
                        </div>
                        <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)] shrink-0">
                          {computedProgress}%
                        </span>
                      </div>
                      <ProgressBar value={computedProgress} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 columns: Today's Schedule, Upcoming Deadlines, Recent Transactions */}
        <div className="lg:col-span-5 space-y-8">
          <section>
            <SectionHeader
              title="Today's Schedule"
              action={
                <button
                  type="button"
                  onClick={() => setActiveSection('calendar')}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  <span>Calendar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            {todaySchedule.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--text-secondary)]">
                No events today.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {todaySchedule.map((ev) => (
                  <div key={ev.id} className="py-3 flex items-start gap-4">
                    <div className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)] w-24 shrink-0 pt-0.5">
                      {ev.startTime}–{ev.endTime}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-normal text-[var(--text-primary)] leading-snug">
                        {ev.title}
                      </div>
                      {(ev.location || ev.category) && (
                        <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                          {ev.location || ev.category}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader
              title="Upcoming Deadlines"
              action={<CalendarClock className="w-4 h-4 text-[var(--text-secondary)]" />}
            />

            {upcomingDeadlines.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--text-secondary)]">
                No upcoming deadlines.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {upcomingDeadlines.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.target)}
                    className="w-full text-left py-3 flex items-center justify-between gap-4 hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-normal text-[var(--text-primary)] truncate">
                        {item.title}
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                        {item.context}
                      </div>
                    </div>
                    <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)] shrink-0">
                      {formatShortDate(item.date)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader
              title="Recent Transactions"
              action={
                <button
                  type="button"
                  onClick={() => setActiveSection('finance')}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  <span>Ledger</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            {recentLedger.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--text-secondary)]">
                No transactions yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {recentLedger.map((entry) => (
                  <div key={entry.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[14px] font-normal text-[var(--text-primary)] truncate">
                        {entry.title}
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                        {entry.categoryLabel} · {entry.currency} · {formatShortDate(entry.date)}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[14px] tabular-nums shrink-0 ${
                        entry.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {entry.type === 'income' ? '+' : '-'}
                      {formatCurrency(entry.amountMinor, entry.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
