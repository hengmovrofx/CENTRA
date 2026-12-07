import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { FieldLabel, Input, Select } from '../components/ui/FormControls';
import { toLocalDateISO } from '../services/seedData';
import { formatShortDate } from '../utils/format';
import { ScheduleEvent } from '../types/lifeos';

export function CalendarPage() {
  const { state, addScheduleEvent, deleteScheduleEvent } = useLifeOS();
  const today = toLocalDateISO(new Date());
  const weekStartsOnMonday = state.preferences.weekStartsOnMonday;

  const weekdays = useMemo(
    () =>
      weekStartsOnMonday
        ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
        : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    [weekStartsOnMonday]
  );

  const [selectedDate, setSelectedDate] = useState(today);
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState<ScheduleEvent['category']>('Deep Work');

  const monthLabel = useMemo(() => {
    const d = new Date(viewMonth.year, viewMonth.month, 1);
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [viewMonth]);

  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(viewMonth.year, viewMonth.month, 1);
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const startOffset = weekStartsOnMonday
      ? (firstOfMonth.getDay() + 6) % 7
      : firstOfMonth.getDay();

    const cells: { iso: string; dayNum: number; inMonth: boolean }[] = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(viewMonth.year, viewMonth.month, -i);
      cells.push({ iso: toLocalDateISO(d), dayNum: d.getDate(), inMonth: false });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewMonth.year, viewMonth.month, day);
      cells.push({ iso: toLocalDateISO(d), dayNum: day, inMonth: true });
    }

    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const needed = 7 - remainder;
      for (let i = 1; i <= needed; i++) {
        const d = new Date(viewMonth.year, viewMonth.month + 1, i);
        cells.push({ iso: toLocalDateISO(d), dayNum: d.getDate(), inMonth: false });
      }
    }

    return cells;
  }, [viewMonth, weekStartsOnMonday]);

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const jumpToToday = () => {
    const now = new Date();
    setSelectedDate(today);
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
  };

  const dayEvents = useMemo(
    () =>
      state.schedule
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [state.schedule, selectedDate]
  );

  const dayTasksDue = useMemo(
    () => state.tasks.filter((t) => t.dueDate === selectedDate),
    [state.tasks, selectedDate]
  );

  const dayProjectDeadlines = useMemo(
    () => state.projects.filter((p) => p.deadline === selectedDate),
    [state.projects, selectedDate]
  );

  const hasActivityOnDate = (iso: string) =>
    state.schedule.some((e) => e.date === iso) ||
    state.tasks.some((t) => !t.completed && t.dueDate === iso) ||
    state.projects.some((p) => p.status !== 'Completed' && p.deadline === iso);

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addScheduleEvent({
      title: title.trim(),
      date: date || selectedDate,
      startTime,
      endTime,
      location: location.trim() || undefined,
      category,
    });
    setTitle('');
    setLocation('');
    setSelectedDate(date || selectedDate);
    setModalOpen(false);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Calendar"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={jumpToToday}>
              Today
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setDate(selectedDate);
                setModalOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Event</span>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 5 cols: Month Calendar */}
        <Surface padding="sm" className="lg:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[16px] font-display font-medium text-[var(--text-primary)]">
              {monthLabel}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
            {weekdays.map((wd) => (
              <div
                key={wd}
                className="text-[11px] font-medium text-[var(--text-secondary)] py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {monthCells.map((cell) => {
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === today;
              const hasItems = hasActivityOnDate(cell.iso);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso)}
                  className={`h-10 rounded-[10px] flex flex-col items-center justify-center relative transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white font-medium'
                      : isToday
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                        : cell.inMonth
                          ? 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          : 'text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="text-[12px] font-mono tabular-nums leading-none">
                    {cell.dayNum}
                  </span>
                  {hasItems && (
                    <span
                      className={`w-1 h-1 rounded-full mt-1 ${
                        isSelected ? 'bg-white/90' : 'bg-[var(--accent)]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </Surface>

        {/* Right 7 cols: Clean Hairline-Divided Agenda */}
        <div className="lg:col-span-7 space-y-8">
          <section>
            <SectionHeader
              title={`Schedule · ${formatShortDate(selectedDate)}`}
              action={<CalendarIcon className="w-4 h-4 text-[var(--text-secondary)]" />}
            />

            {dayEvents.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--text-secondary)]">
                No scheduled events.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {dayEvents.map((ev) => (
                  <div key={ev.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)] w-24 shrink-0 pt-0.5">
                        {ev.startTime}–{ev.endTime}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-normal text-[var(--text-primary)]">
                          {ev.title}
                        </div>
                        <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                          {ev.category}
                          {ev.location ? ` · ${ev.location}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteScheduleEvent(ev.id)}
                      aria-label={`Delete ${ev.title}`}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader title="Tasks & Deadlines" />

            {dayTasksDue.length === 0 && dayProjectDeadlines.length === 0 ? (
              <p className="py-6 text-[13px] text-[var(--text-secondary)]">
                No tasks or deadlines due.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {dayProjectDeadlines.map((proj) => (
                  <div key={proj.id} className="py-3">
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      Project · {proj.area}
                    </div>
                    <div className="text-[14px] font-normal text-[var(--text-primary)] mt-0.5">
                      {proj.name}
                    </div>
                  </div>
                ))}
                {dayTasksDue.map((task) => (
                  <div key={task.id} className="py-3">
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      {task.category} · {task.priority}
                    </div>
                    <div
                      className={`text-[14px] font-normal mt-0.5 ${
                        task.completed
                          ? 'line-through text-[var(--text-secondary)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {task.title}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Add Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Event"
      >
        <form onSubmit={handleAddEvent} className="space-y-4">
          <div>
            <FieldLabel>Title</FieldLabel>
            <Input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Event title"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <FieldLabel>Date</FieldLabel>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Start</FieldLabel>
              <Input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>End</FieldLabel>
              <Input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Category</FieldLabel>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as ScheduleEvent['category'])}
              >
                <option value="Deep Work">Deep Work</option>
                <option value="Academic">Academic</option>
                <option value="Meeting">Meeting</option>
                <option value="Personal">Personal</option>
              </Select>
            </div>
            <div>
              <FieldLabel>Location</FieldLabel>
              <Input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
