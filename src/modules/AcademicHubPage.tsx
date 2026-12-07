import { Check, GraduationCap } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Surface } from '../components/ui/Surface';
import { ProgressBar } from '../components/ui/ProgressBar';
import { formatShortDate } from '../utils/format';

export function AcademicHubPage() {
  const { state, toggleTask, setActiveSection } = useLifeOS();

  const totalCredits = state.courses.reduce((sum, c) => sum + c.credits, 0);
  const academicTasks = state.tasks.filter((t) => t.category === 'Academic');
  const completedAcademic = academicTasks.filter((t) => t.completed).length;
  const pendingAcademic = academicTasks.length - completedAcademic;
  const studyProgress =
    academicTasks.length > 0 ? Math.round((completedAcademic / academicTasks.length) * 100) : 0;

  return (
    <div className="space-y-8">
      <PageHeader title="Academic Hub" meta="Google Classroom · Not connected" />

      {/* Unified Academic Summary Strip */}
      <Surface padding="none">
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
          <div className="p-4 sm:p-5">
            <div className="text-[12px] text-[var(--text-secondary)]">Subjects</div>
            <div className="mt-1 text-xl font-display font-medium font-mono tabular-nums text-[var(--text-primary)]">
              {state.courses.length}
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--text-secondary)] font-mono tabular-nums">
              {totalCredits} credits
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-[12px] text-[var(--text-secondary)]">Open Assignments</div>
            <div className="mt-1 text-xl font-display font-medium font-mono tabular-nums text-[var(--text-primary)]">
              {pendingAcademic}
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[var(--text-secondary)]">Coursework</span>
              <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                {studyProgress}%
              </span>
            </div>
            <ProgressBar value={studyProgress} />
            <div className="text-[12px] text-[var(--text-secondary)] font-mono tabular-nums">
              {completedAcademic}/{academicTasks.length} completed
            </div>
          </div>
        </div>
      </Surface>

      {/* Subjects & Academic Tasks — Clean Hairline Lists on Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-7">
          <SectionHeader
            title="Subjects & Deliverables"
            action={<GraduationCap className="w-4 h-4 text-[var(--text-secondary)]" />}
          />

          <div className="divide-y divide-[var(--border-subtle)]">
            {state.courses.map((course) => (
              <div key={course.id} className="py-4 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-[12px] font-mono text-[var(--text-secondary)]">
                      {course.code} · {course.credits} cr · {course.schedule}
                    </div>
                    <h3 className="text-[14px] font-medium text-[var(--text-primary)] mt-1">
                      {course.title}
                    </h3>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                      {course.instructor}
                    </p>
                  </div>
                  <span className="font-mono text-[14px] font-medium text-[var(--accent)] shrink-0">
                    {course.currentGrade}
                  </span>
                </div>

                <div className="pt-1 flex items-center justify-between gap-4 text-[12px] text-[var(--text-primary)]">
                  <span className="truncate text-[var(--text-secondary)]">
                    Next: <span className="text-[var(--text-primary)]">{course.nextDeliverable}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
                    {formatShortDate(course.nextDueDate)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5">
          <SectionHeader
            title="Academic Tasks"
            action={
              <button
                type="button"
                onClick={() => setActiveSection('tasks')}
                className="text-[12px] font-medium text-[var(--accent)] hover:underline underline-offset-4 cursor-pointer"
              >
                All Tasks
              </button>
            }
          />

          {academicTasks.length === 0 ? (
            <p className="py-6 text-[13px] text-[var(--text-secondary)]">
              No academic tasks.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {academicTasks.map((task) => (
                <li key={task.id} className="py-3 flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    aria-label={`Toggle "${task.title}"`}
                    className={`mt-0.5 w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-90 ${
                      task.completed
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'border-[var(--text-tertiary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {task.completed && <Check className="w-3 h-3" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[14px] font-normal ${
                        task.completed
                          ? 'line-through text-[var(--text-secondary)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {task.title}
                    </div>
                    <div className="text-[12px] text-[var(--text-secondary)] mt-0.5 font-mono tabular-nums">
                      {formatShortDate(task.dueDate)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
