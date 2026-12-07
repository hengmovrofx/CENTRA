import React, { useMemo, useState } from 'react';
import {
  Check,
  FolderKanban,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { ProgressBar } from '../components/ui/ProgressBar';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { FieldLabel, Input, Select, Textarea } from '../components/ui/FormControls';
import { ProjectItem, ProjectStatus } from '../types/lifeos';
import { formatShortDate } from '../utils/format';
import { getRelativeDateISO, toLocalDateISO } from '../services/seedData';

const STATUS_OPTIONS: ProjectStatus[] = ['Active', 'Planning', 'On Hold', 'Completed'];

export function ProjectsPage() {
  const { state, addProject, updateProject, deleteProject, toggleTask, addTask } = useLifeOS();

  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Active');
  const [progress, setProgress] = useState(0);
  const [deadline, setDeadline] = useState(getRelativeDateISO(14));
  const [area, setArea] = useState('Personal');

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [newLinkedTaskTitle, setNewLinkedTaskTitle] = useState('');

  const filteredProjects = useMemo(() => {
    return state.projects.filter((p) =>
      statusFilter === 'all' ? true : p.status === statusFilter
    );
  }, [state.projects, statusFilter]);

  const selectedProject = useMemo(
    () => state.projects.find((p) => p.id === selectedProjectId) ?? null,
    [state.projects, selectedProjectId]
  );

  const getComputedProgress = (proj: ProjectItem) => {
    const linked = state.tasks.filter((t) => t.projectId === proj.id);
    if (linked.length === 0) return proj.progress;
    return Math.round((linked.filter((t) => t.completed).length / linked.length) * 100);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setStatus('Active');
    setProgress(0);
    setDeadline(getRelativeDateISO(14));
    setArea('Personal');
    setFormOpen(true);
  };

  const openEditModal = (proj: ProjectItem) => {
    setEditingId(proj.id);
    setName(proj.name);
    setDescription(proj.description);
    setStatus(proj.status);
    setProgress(proj.progress);
    setDeadline(proj.deadline);
    setArea(proj.area);
    setFormOpen(true);
  };

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (editingId) {
      updateProject(editingId, {
        name: name.trim(),
        description: description.trim(),
        status,
        progress,
        deadline,
        area: area.trim() || 'Personal',
      });
    } else {
      addProject({
        name: name.trim(),
        description: description.trim(),
        status,
        progress,
        deadline,
        area: area.trim() || 'Personal',
      });
    }
    setFormOpen(false);
  };

  const handleAddLinkedTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !newLinkedTaskTitle.trim()) return;
    addTask({
      title: newLinkedTaskTitle.trim(),
      completed: false,
      priority: 'medium',
      dueDate: selectedProject.deadline || toLocalDateISO(new Date()),
      category: 'Personal',
      projectId: selectedProject.id,
    });
    setNewLinkedTaskTitle('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Personal Projects"
        actions={
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="w-3.5 h-3.5" />
            <span>New Project</span>
          </Button>
        }
      />

      {/* Filter & View Switcher Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <SegmentedControl
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'All', count: state.projects.length },
            ...STATUS_OPTIONS.map((s) => ({
              value: s,
              label: s,
              count: state.projects.filter((p) => p.status === s).length,
            })),
          ]}
        />

        <div className="inline-flex items-center gap-0.5 p-1 bg-[var(--bg-sidebar)] dark:bg-[#242426] rounded-[11px] border border-[var(--border-subtle)] self-start md:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('cards')}
            aria-label="Card view"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap ${
              viewMode === 'cards'
                ? 'bg-[var(--bg-surface)] dark:bg-[#38383A] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-label="List view"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-medium transition-all cursor-pointer whitespace-nowrap ${
              viewMode === 'list'
                ? 'bg-[var(--bg-surface)] dark:bg-[#38383A] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>List</span>
          </button>
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <Surface padding="none">
          <EmptyState
            icon={FolderKanban}
            title="No projects"
            actionLabel="New Project"
            onAction={openCreateModal}
          />
        </Surface>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredProjects.map((proj) => {
            const linkedTasks = state.tasks.filter((t) => t.projectId === proj.id);
            const completedCount = linkedTasks.filter((t) => t.completed).length;
            const pct = getComputedProgress(proj);

            return (
              <Surface key={proj.id} className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] text-[var(--text-secondary)]">
                        {proj.area} · {proj.status}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedProjectId(proj.id)}
                        className="text-left text-[16px] font-display font-medium text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors mt-1 cursor-pointer"
                      >
                        {proj.name}
                      </button>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(proj)}
                        aria-label={`Edit ${proj.name}`}
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteProject(proj.id)}
                        aria-label={`Delete ${proj.name}`}
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {proj.description && (
                    <p className="text-[13px] text-[var(--text-secondary)] mt-2 leading-relaxed">
                      {proj.description}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--text-secondary)]">
                      {linkedTasks.length > 0
                        ? `${completedCount}/${linkedTasks.length} tasks`
                        : 'Progress'}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                      {pct}%
                    </span>
                  </div>
                  <ProgressBar
                    value={pct}
                    tone={proj.status === 'Completed' ? 'success' : 'default'}
                  />

                  <div className="flex items-center justify-between pt-1 text-[12px]">
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      Due {formatShortDate(proj.deadline)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedProjectId(proj.id)}
                      className="font-medium text-[var(--accent)] hover:underline underline-offset-4 cursor-pointer"
                    >
                      Tasks ({linkedTasks.length})
                    </button>
                  </div>
                </div>
              </Surface>
            );
          })}
        </div>
      ) : (
        <Surface padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-secondary)]">
                  <th className="py-2.5 px-5 font-medium">Project</th>
                  <th className="py-2.5 px-4 font-medium">Area</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 w-44 font-medium">Progress</th>
                  <th className="py-2.5 px-4 font-medium">Tasks</th>
                  <th className="py-2.5 px-4 font-medium">Deadline</th>
                  <th className="py-2.5 px-5 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[14px]">
                {filteredProjects.map((proj) => {
                  const linkedTasks = state.tasks.filter((t) => t.projectId === proj.id);
                  const pct = getComputedProgress(proj);
                  return (
                    <tr
                      key={proj.id}
                      className="hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <button
                          type="button"
                          onClick={() => setSelectedProjectId(proj.id)}
                          className="font-normal text-[var(--text-primary)] hover:text-[var(--accent)] text-left cursor-pointer transition-colors"
                        >
                          {proj.name}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-[12px] text-[var(--text-secondary)]">
                        {proj.area}
                      </td>
                      <td className="py-3.5 px-4 text-[12px] text-[var(--text-primary)]">
                        {proj.status}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1">
                            <ProgressBar value={pct} />
                          </div>
                          <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)] w-9 text-right">
                            {pct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[12px] font-mono tabular-nums text-[var(--text-secondary)]">
                        {linkedTasks.filter((t) => t.completed).length}/{linkedTasks.length}
                      </td>
                      <td className="py-3.5 px-4 text-[12px] font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {formatShortDate(proj.deadline)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(proj)}
                          aria-label={`Edit ${proj.name}`}
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteProject(proj.id)}
                          aria-label={`Delete ${proj.name}`}
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] cursor-pointer"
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
      )}

      {/* Create / Edit Project Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Project' : 'New Project'}
      >
        <form onSubmit={handleSaveProject} className="space-y-4">
          <div>
            <FieldLabel>Name</FieldLabel>
            <Input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Project name"
            />
          </div>

          <div>
            <FieldLabel>Description</FieldLabel>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Scope or notes..."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <FieldLabel>Status</FieldLabel>
              <Select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>Area</FieldLabel>
              <Input
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Personal"
              />
            </div>
            <div>
              <FieldLabel>Deadline</FieldLabel>
              <Input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[12px] mb-1.5">
              <span className="font-medium text-[var(--text-secondary)]">
                Baseline progress
              </span>
              <span className="font-mono tabular-nums text-[var(--text-primary)]">
                {progress}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              {editingId ? 'Save' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Project Detail & Linked Tasks Modal */}
      <Modal
        open={Boolean(selectedProject)}
        onClose={() => setSelectedProjectId(null)}
        title={selectedProject?.name ?? ''}
        subtitle={
          selectedProject
            ? `${selectedProject.area} · ${selectedProject.status} · Due ${formatShortDate(selectedProject.deadline)}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {selectedProject && (
          <div className="space-y-5">
            {selectedProject.description && (
              <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
                {selectedProject.description}
              </p>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--text-secondary)]">Progress</span>
                <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                  {getComputedProgress(selectedProject)}%
                </span>
              </div>
              <ProgressBar value={getComputedProgress(selectedProject)} />
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
              <h3 className="text-[12px] font-medium text-[var(--text-secondary)]">
                Linked Tasks
              </h3>

              <form onSubmit={handleAddLinkedTask} className="flex items-center gap-2">
                <Input
                  type="text"
                  value={newLinkedTaskTitle}
                  onChange={(e) => setNewLinkedTaskTitle(e.target.value)}
                  placeholder="Add task..."
                />
                <Button type="submit" size="sm">
                  Add
                </Button>
              </form>

              {(() => {
                const linked = state.tasks.filter((t) => t.projectId === selectedProject.id);
                if (linked.length === 0) {
                  return (
                    <p className="text-[12px] text-[var(--text-secondary)] py-2">
                      No linked tasks.
                    </p>
                  );
                }
                return (
                  <ul className="divide-y divide-[var(--border-subtle)]">
                    {linked.map((task) => (
                      <li key={task.id} className="py-2.5 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => toggleTask(task.id)}
                          className={`w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-90 ${
                            task.completed
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'border-[var(--text-tertiary)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {task.completed && <Check className="w-3 h-3" />}
                        </button>
                        <span
                          className={`text-[14px] flex-1 ${
                            task.completed
                              ? 'line-through text-[var(--text-secondary)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {task.title}
                        </span>
                        <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                          {formatShortDate(task.dueDate)}
                        </span>
                      </li>
                    ))}
                  </ul>
                );
              })()}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
