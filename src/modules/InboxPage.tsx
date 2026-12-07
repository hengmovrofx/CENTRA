import React, { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowUpRight, Inbox, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/FormControls';
import { InboxItemKind, InboxItemStatus } from '../types/lifeos';
import { formatShortDate } from '../utils/format';

export function InboxPage() {
  const {
    state,
    addInboxItem,
    updateInboxItem,
    deleteInboxItem,
    convertInboxToTask,
    setActiveSection,
    notify,
  } = useLifeOS();

  const [content, setContent] = useState('');
  const [kind, setKind] = useState<InboxItemKind>('idea');
  const [tag, setTag] = useState('');
  const [statusFilter, setStatusFilter] = useState<InboxItemStatus>('unorganized');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [draftText, setDraftText] = useState('');
  const [draftTag, setDraftTag] = useState('');

  const filteredItems = useMemo(
    () => state.inbox.filter((item) => item.status === statusFilter),
    [state.inbox, statusFilter]
  );

  const selectedItem = useMemo(
    () =>
      filteredItems.find((item) => item.id === selectedId) ?? filteredItems[0] ?? null,
    [filteredItems, selectedId]
  );

  useEffect(() => {
    if (selectedItem) {
      setDraftText(selectedItem.content);
      setDraftTag(selectedItem.tag ?? '');
    }
  }, [selectedItem?.id, selectedItem?.content, selectedItem?.tag]);

  const handleCapture = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    addInboxItem(content, kind, tag);
    setContent('');
    setTag('');
    setStatusFilter('unorganized');
    setSelectedId(null);
  };

  const handleSaveSelected = () => {
    if (!selectedItem || !draftText.trim()) return;
    updateInboxItem(selectedItem.id, {
      content: draftText.trim(),
      tag: draftTag.trim() || undefined,
    });
    notify('Saved', 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Universal Inbox" />

      {/* Rapid Capture Strip */}
      <Surface padding="sm">
        <form onSubmit={handleCapture} className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Input
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write a note, idea, or reminder..."
              className="flex-1"
            />
            <Button type="submit" size="md">
              <Plus className="w-4 h-4" />
              <span>Capture</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1">
              {(['idea', 'note', 'reminder'] as InboxItemKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium capitalize transition-colors cursor-pointer ${
                    kind === k
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-canvas)] dark:bg-[#1C1C1E]'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="Tag"
              className="w-44 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] dark:bg-[#1C1C1E] px-2.5 py-1 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
            />
          </div>
        </form>
      </Surface>

      {/* Filter Tabs */}
      <SegmentedControl
        value={statusFilter}
        onChange={(val) => {
          setStatusFilter(val);
          setSelectedId(null);
        }}
        options={[
          {
            value: 'unorganized',
            label: 'Unorganized',
            count: state.inbox.filter((i) => i.status === 'unorganized').length,
          },
          {
            value: 'organized',
            label: 'Converted',
            count: state.inbox.filter((i) => i.status === 'organized').length,
          },
          {
            value: 'archived',
            label: 'Archived',
            count: state.inbox.filter((i) => i.status === 'archived').length,
          },
        ]}
      />

      {/* Two-Pane Master-Detail Workspace */}
      {filteredItems.length === 0 ? (
        <Surface padding="none">
          <EmptyState
            icon={Inbox}
            title={statusFilter === 'unorganized' ? 'Inbox clear' : `No ${statusFilter} items`}
          />
        </Surface>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left 5 cols: Note list */}
          <Surface padding="none" className="lg:col-span-5 overflow-hidden">
            <ul className="divide-y divide-[var(--border-subtle)]">
              {filteredItems.map((item) => {
                const isSelected = selectedItem?.id === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent-soft)]'
                          : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="text-[14px] font-normal text-[var(--text-primary)] line-clamp-2 leading-snug">
                        {item.content}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 mt-1 text-[12px] text-[var(--text-secondary)]">
                        <span className="capitalize">{item.kind}</span>
                        {item.tag && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.tag}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatShortDate(item.createdAt)}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Surface>

          {/* Right 7 cols: Focused Note Editor */}
          {selectedItem && (
            <Surface className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                  {formatShortDate(selectedItem.createdAt)}
                </span>

                <div className="flex items-center gap-1">
                  {(['idea', 'note', 'reminder'] as InboxItemKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => updateInboxItem(selectedItem.id, { kind: k })}
                      className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium capitalize transition-colors cursor-pointer ${
                        selectedItem.kind === k
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={4}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                className="w-full bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none resize-y"
                placeholder="Write here..."
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draftTag}
                    onChange={(e) => setDraftTag(e.target.value)}
                    placeholder="Tag"
                    aria-label="Tag"
                    className="w-36 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] dark:bg-[#1C1C1E] px-2.5 py-1 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/35"
                  />
                  {(draftText.trim() !== selectedItem.content ||
                    (draftTag.trim() || undefined) !== selectedItem.tag) && (
                    <Button size="sm" variant="secondary" onClick={handleSaveSelected}>
                      Save
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedItem.status === 'unorganized' && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => convertInboxToTask(selectedItem.id)}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        <span>Convert to Task</span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => updateInboxItem(selectedItem.id, { status: 'archived' })}
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive</span>
                      </Button>
                    </>
                  )}

                  {selectedItem.status === 'organized' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveSection('tasks')}
                    >
                      Open Tasks
                    </Button>
                  )}

                  {selectedItem.status !== 'unorganized' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => updateInboxItem(selectedItem.id, { status: 'unorganized' })}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore</span>
                    </Button>
                  )}

                  <button
                    type="button"
                    onClick={() => deleteInboxItem(selectedItem.id)}
                    aria-label="Delete item"
                    title="Delete"
                    className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Surface>
          )}
        </div>
      )}
    </div>
  );
}
