import { useState } from 'react';
import { Bot, Send } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { PageHeader } from '../components/ui/PageHeader';
import { Surface } from '../components/ui/Surface';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/FormControls';

const PLANNED_WORKFLOWS = [
  {
    title: 'Daily Briefing',
    prompt: 'Prepare a concise plan for my schedule and top 3 priorities today.',
  },
  {
    title: 'Inbox Triage',
    prompt: 'Review my unorganized inbox items and propose clean task titles and priorities.',
  },
  {
    title: 'Spending Check',
    prompt: 'Analyze my spending categories this month and highlight any tight budgets.',
  },
];

export function AIAssistantPage() {
  const { state, setActiveSection } = useLifeOS();
  const [draftPrompt, setDraftPrompt] = useState('');

  const pendingTasks = state.tasks.filter((t) => !t.completed).length;
  const unorganizedInbox = state.inbox.filter((i) => i.status === 'unorganized').length;
  const activeProjects = state.projects.filter((p) => p.status === 'Active').length;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <PageHeader
        title="AI Assistant"
        meta="Local preview · Backend not connected"
        actions={
          <Button variant="secondary" size="sm" onClick={() => setActiveSection('settings')}>
            Settings
          </Button>
        }
      />

      <Surface className="space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] flex items-center justify-center text-[var(--accent)] shrink-0">
            <Bot className="w-4.5 h-4.5" />
          </div>
          <div>
            <p className="text-[14px] text-[var(--text-primary)]">
              Connect a backend to query your workspace with natural language.
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] font-mono tabular-nums text-[var(--text-secondary)]">
              <span>{pendingTasks} Tasks</span>
              <span>{activeProjects} Projects</span>
              <span>{unorganizedInbox} Inbox</span>
              <span>{state.transactions.length} Transactions</span>
            </div>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {PLANNED_WORKFLOWS.map((wf) => (
            <button
              key={wf.title}
              type="button"
              onClick={() => setDraftPrompt(wf.prompt)}
              className="w-full text-left py-3 px-2 -mx-2 rounded-lg hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              <div className="text-[14px] font-normal text-[var(--text-primary)]">{wf.title}</div>
              <div className="text-[12px] text-[var(--text-secondary)] mt-0.5">{wf.prompt}</div>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            type="text"
            value={draftPrompt}
            onChange={(e) => setDraftPrompt(e.target.value)}
            placeholder="Draft a prompt..."
            className="flex-1"
          />
          <Button type="button" size="md" disabled>
            <Send className="w-3.5 h-3.5" />
            <span>Unavailable</span>
          </Button>
        </div>
      </Surface>
    </div>
  );
}
