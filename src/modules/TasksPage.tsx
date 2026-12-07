import React, { useMemo, useState } from 'react';
import { Check, CheckSquare, Flag, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { FieldLabel, Input, Select, Textarea } from '../components/ui/FormControls';
import { TaskCategory, TaskItem, TaskPriority } from '../types/lifeos';
import { formatShortDate, isDatePast } from '../utils/format';
import { toLocalDateISO } from '../services/seedData';

const CATEGORIES: TaskCategory[] = ['Personal', 'Work', 'Academic', 'Finance', 'Health'];

type SmartListFilter = 'pending' | 'today' | 'flagged' | 'completed' | 'all';

export function TasksPage() {
  const { state, addTask, updateTask, toggleTask, deleteTask } = useLifeOS();
  const today = toLocalDateISO(new Date());

  const [smartFilter, setSmartFilter] = useState<SmartListFilter>('pending');
  const [categoryFilter, setCategoryFilter] = useState<'All' | TaskCategory>('All');
  const [search, setSearch] = useState('');
  const [inlineTitle, setInlineTitle] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(today);
  const [category, setCategory] = useState<TaskCategory>('Personal');
  const [projectId, setProjectId] = useState<string>('');

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const priorityRank = { high: 0, medium: 1, low: 2 };

    return state.tasks
      .filter((t) => {
        if (smartFilter === 'pending' && t.completed) return false;
        if (smartFilter === 'today' && (t.completed || t.dueDate > today)) return false;
        if (smartFilter === 'flagged' && (t.completed || t.priority !== 'high')) return false;
        if (smartFilter === 'completed' && !t.completed) return false;
        if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
        if (
          q &&
          !t.title.toLowerCase().includes(q) &&
          !(t.notes ?? '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        return priorityRank[a.priority] - priorityRank[b.priority];
      });
  }, [state.tasks, smartFilter, categoryFilter, search, today]);

  const handleInlineAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineTitle.trim()) return;
    addTask({
      title: inlineTitle.trim(),
      completed: false,
      priority: smartFilter === 'flagged' ? 'high' : 'medium',
      dueDate: today,
      category: categoryFilter === 'All' ? 'Personal' : categoryFilter,
    });
    setInlineTitle('');
  };

  const openCreateModal = () => {
    setEditingTask(null);
    setTitle('');
    setNotes('');
    setPriority('medium');
    setDueDate(today);
    setCategory(categoryFilter === 'All' ? 'Personal' : categoryFilter);
    setProjectId('');
    setModalOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingTask(task);
    setTitle(task.title);
    setNotes(task.notes ?? '');
    setPriority(task.priority);
    setDueDate(task.dueDate);
    setCategory(task.category);
    setProjectId(task.projectId ?? '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const payload = {
      title: title.trim(),
      notes: notes.trim() || undefined,
      priority,
      dueDate: dueDate || today,
      category,
      projectId: projectId || undefined,
    };

    if (editingTask) {
      updateTask(editingTask.id, payload);
    } else {
      addTask({ ...payload, completed: false });
    }
    setModalOpen(false);
  };

  const getProjectName = (id?: string) => {
    if (!id) return null;
    return state.projects.find((p) => p.id === id)?.name ?? null;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tasks"
        actions={
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="w-3.5 h-3.5" />
            <span>New Task</span>
          </Button>
        }
      />

      {/* Smart Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            value={smartFilter}
            onChange={setSmartFilter}
            options={[
              {
                value: 'pending',
                label: 'Pending',
                count: state.tasks.filter((t) => !t.completed).length,
              },
              {
                value: 'today',
                label: 'Today',
                count: state.tasks.filter((t) => !t.completed && t.dueDate <= today).length,
              },
              {
                value: 'flagged',
                label: 'High',
                count: state.tasks.filter((t) => !t.completed && t.priority === 'high').length,
              },
              {
                value: 'completed',
                label: 'Completed',
                count: state.tasks.filter((t) => t.completed).length,
              },
              { value: 'all', label: 'All', count: state.tasks.length },
            ]}
          />

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | TaskCategory)}
            className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] min-h-[34px] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
          >
            <option value="All">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full lg:w-60">
          <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="w-full pl-8 pr-3 py-1.5 text-[12px] rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
          />
        </div>
      </div>

      {/* Reminders List Surface */}
      <Surface padding="none">
        <form
          onSubmit={handleInlineAdd}
          className="px-5 py-3 border-b border-[var(--border-subtle)] flex items-center gap-3.5"
        >
          <span className="w-[18px] h-[18px] rounded-full border border-dashed border-[var(--text-tertiary)] flex items-center justify-center shrink-0 text-[var(--text-secondary)]">
            <Plus className="w-3 h-3" />
          </span>
          <input
            type="text"
            value={inlineTitle}
            onChange={(e) => setInlineTitle(e.target.value)}
            placeholder="New task..."
            className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          {inlineTitle.trim() && (
            <Button type="submit" size="sm" variant="secondary">
              Add
            </Button>
          )}
        </form>

        {filteredTasks.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title="No tasks"
            actionLabel="New Task"
            onAction={openCreateModal}
          />
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {filteredTasks.map((task) => {
              const overdue = !task.completed && isDatePast(task.dueDate);
              const projectName = getProjectName(task.projectId);
              return (
                <li
                  key={task.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-[var(--bg-hover)] transition-colors group"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleTask(task.id)}
                      aria-label={
                        task.completed
                          ? `Mark "${task.title}" incomplete`
                          : `Mark "${task.title}" completed`
                      }
                      className={`mt-0.5 w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-all duration-150 cursor-pointer active:scale-90 ${
                        task.completed
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                          : 'border-[var(--text-tertiary)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {task.completed && <Check className="w-3 h-3" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[14px] font-normal leading-snug transition-colors ${
                          task.completed
                            ? 'line-through text-[var(--text-secondary)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {task.title}
                      </div>
                      {task.notes && (
                        <p className="text-[12px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                          {task.notes}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[12px] text-[var(--text-secondary)]">
                        {task.priority === 'high' && (
                          <>
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                              <Flag className="w-3 h-3" />
                              <span>High</span>
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {task.priority === 'low' && (
                          <>
                            <span>Low</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{task.category}</span>
                        {projectName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{projectName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono tabular-nums ${
                            overdue ? 'text-red-600 dark:text-red-400' : ''
                          }`}
                        >
                          {overdue
                            ? `Overdue · ${formatShortDate(task.dueDate)}`
                            : formatShortDate(task.dueDate)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 opacity-90 sm:opacity-60 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => openEditModal(task)}
                      aria-label={`Edit "${task.title}"`}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTask(task.id)}
                      aria-label={`Delete "${task.title}"`}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Surface>

      {/* Create / Edit Task Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? 'Edit Task' : 'New Task'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel>Title</FieldLabel>
            <Input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title"
            />
          </div>

          <div>
            <FieldLabel>Notes</FieldLabel>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <FieldLabel>Priority</FieldLabel>
              <Select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </Select>
            </div>
            <div>
              <FieldLabel>Category</FieldLabel>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>Due Date</FieldLabel>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <FieldLabel>Project</FieldLabel>
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">None</option>
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              {editingTask ? 'Save' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
