import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { ProgressBar } from '../components/ui/ProgressBar';
import { FieldLabel, Input } from '../components/ui/FormControls';
import { getRelativeDateISO, toLocalDateISO } from '../services/seedData';

export function HabitsPage() {
  const { state, toggleHabitDate, addHabit, deleteHabit } = useLifeOS();
  const today = toLocalDateISO(new Date());

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [frequencyLabel, setFrequencyLabel] = useState('Daily');
  const [targetDays, setTargetDays] = useState(5);

  const last7Days = [-6, -5, -4, -3, -2, -1, 0].map((offset) => {
    const iso = getRelativeDateISO(offset);
    const d = new Date(`${iso}T00:00:00`);
    return {
      iso,
      shortDay: d.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNum: d.getDate(),
      isToday: iso === today,
    };
  });

  const handleAddHabit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addHabit(name, frequencyLabel, targetDays);
    setName('');
    setFrequencyLabel('Daily');
    setTargetDays(5);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Habits"
        actions={
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            <span>New Habit</span>
          </Button>
        }
      />

      {/* 7-Day Matrix */}
      <Surface padding="none">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)]">
                <th className="py-3.5 px-5 font-medium min-w-[200px]">Routine</th>
                {last7Days.map((day) => (
                  <th key={day.iso} className="py-3.5 px-2 text-center font-medium w-14">
                    <div className={day.isToday ? 'text-[var(--accent)] font-medium' : ''}>
                      {day.shortDay}
                    </div>
                    <div className="font-mono text-[11px] tabular-nums opacity-70">
                      {day.dayNum}
                    </div>
                  </th>
                ))}
                <th className="py-3.5 px-4 text-right font-medium min-w-[120px]">Weekly</th>
                <th className="py-3.5 pr-4 w-10">
                  <span className="sr-only">Delete</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {state.habits.map((habit) => {
                const completedInWindow = last7Days.filter((d) =>
                  habit.completedDates.includes(d.iso)
                ).length;
                const pct =
                  habit.targetDaysPerWeek > 0
                    ? Math.min(100, (completedInWindow / habit.targetDaysPerWeek) * 100)
                    : 0;

                return (
                  <tr
                    key={habit.id}
                    className="hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="text-[14px] font-normal text-[var(--text-primary)]">
                        {habit.name}
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                        {habit.frequencyLabel} · {habit.targetDaysPerWeek}d/wk
                      </div>
                    </td>

                    {last7Days.map((day) => {
                      const done = habit.completedDates.includes(day.iso);
                      return (
                        <td key={day.iso} className="py-3.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => toggleHabitDate(habit.id, day.iso)}
                            aria-label={`Toggle ${habit.name} on ${day.iso}`}
                            className={`w-8 h-8 rounded-[10px] border inline-flex items-center justify-center transition-all cursor-pointer active:scale-90 ${
                              done
                                ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                : 'border-[var(--border-subtle)] hover:border-[var(--accent)] text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      );
                    })}

                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-2.5">
                        <div className="w-16">
                          <ProgressBar
                            value={pct}
                            tone={pct >= 100 ? 'success' : 'default'}
                          />
                        </div>
                        <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                          {completedInWindow}/{habit.targetDaysPerWeek}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => deleteHabit(habit.id)}
                        aria-label={`Delete ${habit.name}`}
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Add Habit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Habit"
      >
        <form onSubmit={handleAddHabit} className="space-y-4">
          <div>
            <FieldLabel>Name</FieldLabel>
            <Input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Routine name"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Cadence</FieldLabel>
              <Input
                type="text"
                value={frequencyLabel}
                onChange={(e) => setFrequencyLabel(e.target.value)}
                placeholder="Daily"
              />
            </div>
            <div>
              <FieldLabel>Weekly Target (days)</FieldLabel>
              <Input
                type="number"
                min={1}
                max={7}
                value={targetDays}
                onChange={(e) => setTargetDays(Number(e.target.value))}
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Create
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
