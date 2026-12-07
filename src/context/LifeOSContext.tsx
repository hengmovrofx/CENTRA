import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  AllowanceFrequency,
  AllowanceRecord,
  AllowanceSource,
  BudgetCategoryLimit,
  CurrencyCode,
  ExpenseCategory,
  InboxItem,
  InboxItemKind,
  LifeOSState,
  NavSection,
  ProjectItem,
  ScheduleEvent,
  TaskItem,
  ThemeMode,
  TransactionItem,
  UserPreferences,
} from '../types/lifeos';
import { lifeOSRepository } from '../services/storage';
import { toLocalDateISO } from '../services/seedData';
import { validateCentraExportPayload } from '../shared/contracts';
import { assertSafeIntegerMinor, isSupportedCurrency } from '../utils/money';
import { parseISODateTuple, syncAllowanceSchedule } from '../utils/allowanceSchedule';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'success' | 'error';
}

export interface NewAllowanceSourceInput {
  name: string;
  amountMinor: number;
  currency: CurrencyCode;
  frequency: AllowanceFrequency;
  startDate: string;
  endDate?: string;
  notes?: string;
}

export interface ManualAllowanceInput {
  title: string;
  currency: CurrencyCode;
  amountMinor: number;
  status: 'expected' | 'received';
  date: string;
  notes?: string;
}

interface LifeOSContextValue {
  state: LifeOSState;
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  quickCaptureOpen: boolean;
  setQuickCaptureOpen: (open: boolean) => void;
  toasts: ToastMessage[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  // Theme & Preferences
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  updatePreferences: (patch: Partial<UserPreferences>) => void;

  // Tasks
  addTask: (task: Omit<TaskItem, 'id' | 'createdAt'>) => void;
  updateTask: (id: string, patch: Partial<TaskItem>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;

  // Projects
  addProject: (project: Omit<ProjectItem, 'id' | 'updatedAt'>) => void;
  updateProject: (id: string, patch: Partial<ProjectItem>) => void;
  deleteProject: (id: string) => void;

  // Finance
  addTransaction: (tx: Omit<TransactionItem, 'id'>) => void;
  deleteTransaction: (id: string) => void;
  updateBudgetLimit: (
    category: ExpenseCategory,
    currency: CurrencyCode,
    monthlyLimitMinor: number
  ) => void;

  // Allowance Tracker
  addAllowanceSource: (input: NewAllowanceSourceInput) => void;
  updateAllowanceSource: (
    id: string,
    patch: Partial<
      Pick<
        AllowanceSource,
        'name' | 'amountMinor' | 'currency' | 'frequency' | 'startDate' | 'endDate' | 'notes'
      >
    >
  ) => void;
  pauseAllowanceSource: (id: string, pauseDate?: string) => void;
  resumeAllowanceSource: (id: string, restartDate: string) => void;
  deleteAllowanceSource: (id: string) => void;
  markAllowanceRecordReceived: (
    recordId: string,
    receivedAmountMinor: number,
    receivedDate: string,
    notes?: string
  ) => void;
  markAllowanceRecordSkipped: (recordId: string) => void;
  addManualAllowanceRecord: (input: ManualAllowanceInput) => void;
  deleteAllowanceRecord: (recordId: string) => void;

  // Inbox
  addInboxItem: (content: string, kind: InboxItemKind, tag?: string) => void;
  updateInboxItem: (id: string, patch: Partial<InboxItem>) => void;
  deleteInboxItem: (id: string) => void;
  convertInboxToTask: (inboxId: string, priority?: TaskItem['priority'], dueDate?: string) => void;

  // Schedule
  addScheduleEvent: (event: Omit<ScheduleEvent, 'id'>) => void;
  deleteScheduleEvent: (id: string) => void;

  // Habits
  toggleHabitDate: (habitId: string, dateISO: string) => void;
  addHabit: (name: string, frequencyLabel: string, targetDaysPerWeek: number) => void;
  deleteHabit: (habitId: string) => void;

  // Data management & migration safety
  hasRollback: boolean;
  hasPreV2Backup: boolean;
  migrationNotice: string | null;
  getPreV2RawBackup: () => string | null;
  importVerifiedBackup: (rawJson: string) => { ok: boolean; message: string };
  rollbackImport: () => void;
  resetAllData: () => void;
}

const LifeOSContext = createContext<LifeOSContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function LifeOSProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<LifeOSState>(() => lifeOSRepository.loadState());
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [hasRollback, setHasRollback] = useState<boolean>(() =>
    lifeOSRepository.hasRollbackSnapshot()
  );
  const [hasPreV2Backup, setHasPreV2Backup] = useState<boolean>(() =>
    lifeOSRepository.hasPreV2Backup()
  );
  const [migrationNotice, setMigrationNotice] = useState<string | null>(() =>
    lifeOSRepository.getMigrationNotice()
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  // Persist state on change
  useEffect(() => {
    lifeOSRepository.saveState(state);
  }, [state]);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.preferences.theme]);

  // Global keyboard shortcut Cmd/Ctrl + K for Quick Capture
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickCaptureOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, theme },
    }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        theme: prev.preferences.theme === 'light' ? 'dark' : 'light',
      },
    }));
  }, []);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setState((prev) => {
      const nextCurrency =
        patch.currency !== undefined && isSupportedCurrency(patch.currency)
          ? patch.currency
          : prev.preferences.currency;
      return {
        ...prev,
        preferences: { ...prev.preferences, ...patch, currency: nextCurrency },
      };
    });
  }, []);

  // Tasks
  const addTask = useCallback(
    (task: Omit<TaskItem, 'id' | 'createdAt'>) => {
      const newTask: TaskItem = {
        ...task,
        id: makeId('task'),
        createdAt: toLocalDateISO(new Date()),
      };
      setState((prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }));
      notify('Task added', 'success');
    },
    [notify]
  );

  const updateTask = useCallback(
    (id: string, patch: Partial<TaskItem>) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
      notify('Task updated');
    },
    [notify]
  );

  const toggleTask = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)),
    }));
  }, []);

  const deleteTask = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== id),
      }));
      notify('Task removed');
    },
    [notify]
  );

  // Projects
  const addProject = useCallback(
    (project: Omit<ProjectItem, 'id' | 'updatedAt'>) => {
      const newProject: ProjectItem = {
        ...project,
        id: makeId('proj'),
        updatedAt: toLocalDateISO(new Date()),
      };
      setState((prev) => ({ ...prev, projects: [newProject, ...prev.projects] }));
      notify('Project created', 'success');
    },
    [notify]
  );

  const updateProject = useCallback(
    (id: string, patch: Partial<ProjectItem>) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === id ? { ...p, ...patch, updatedAt: toLocalDateISO(new Date()) } : p
        ),
      }));
      notify('Project updated');
    },
    [notify]
  );

  const deleteProject = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.filter((p) => p.id !== id),
        tasks: prev.tasks.map((t) => (t.projectId === id ? { ...t, projectId: undefined } : t)),
      }));
      notify('Project removed');
    },
    [notify]
  );

  // Finance
  const addTransaction = useCallback(
    (tx: Omit<TransactionItem, 'id'>) => {
      assertSafeIntegerMinor(tx.amountMinor, 'transaction amountMinor');
      if (tx.amountMinor <= 0) {
        notify('Amount must be greater than zero', 'error');
        return;
      }
      if (!isSupportedCurrency(tx.currency)) {
        notify('Only USD and KHR are supported', 'error');
        return;
      }
      const newTx: TransactionItem = {
        ...tx,
        id: makeId('tx'),
      };
      setState((prev) => ({
        ...prev,
        transactions: [newTx, ...prev.transactions],
      }));
      notify(tx.type === 'income' ? 'Income recorded' : 'Expense recorded', 'success');
    },
    [notify]
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
      }));
      notify('Transaction deleted');
    },
    [notify]
  );

  const updateBudgetLimit = useCallback(
    (category: ExpenseCategory, currency: CurrencyCode, monthlyLimitMinor: number) => {
      assertSafeIntegerMinor(monthlyLimitMinor, 'monthlyLimitMinor');
      if (monthlyLimitMinor < 0 || !isSupportedCurrency(currency)) return;
      setState((prev) => {
        const exists = prev.budgets.some(
          (b) => b.category === category && b.currency === currency
        );
        const budgets: BudgetCategoryLimit[] = exists
          ? prev.budgets.map((b) =>
              b.category === category && b.currency === currency
                ? { ...b, monthlyLimitMinor }
                : b
            )
          : [...prev.budgets, { category, currency, monthlyLimitMinor }];
        return { ...prev, budgets };
      });
    },
    []
  );

  // Allowance Tracker
  const addAllowanceSource = useCallback(
    (input: NewAllowanceSourceInput) => {
      assertSafeIntegerMinor(input.amountMinor, 'allowance amountMinor');
      if (!input.name.trim() || input.amountMinor <= 0 || !isSupportedCurrency(input.currency)) {
        notify('Enter a valid allowance name, currency, and amount', 'error');
        return;
      }
      if (!parseISODateTuple(input.startDate)) {
        notify('Invalid start date', 'error');
        return;
      }
      if (input.endDate && (!parseISODateTuple(input.endDate) || input.endDate < input.startDate)) {
        notify('End date must be on or after start date', 'error');
        return;
      }

      const today = toLocalDateISO(new Date());
      const newSource: AllowanceSource = {
        id: makeId('alwsrc'),
        name: input.name.trim(),
        amountMinor: input.amountMinor,
        currency: input.currency,
        frequency: input.frequency,
        startDate: input.startDate,
        endDate: input.endDate || undefined,
        status: 'active',
        notes: input.notes?.trim() || undefined,
        createdAt: today,
        updatedAt: today,
      };

      setState((prev) => {
        const nextSources = [newSource, ...prev.allowanceSources];
        const synced = syncAllowanceSchedule(nextSources, prev.allowanceRecords, today);
        return {
          ...prev,
          allowanceSources: nextSources,
          allowanceRecords: synced.records,
        };
      });
      notify('Allowance source added', 'success');
    },
    [notify]
  );

  const updateAllowanceSource = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          AllowanceSource,
          'name' | 'amountMinor' | 'currency' | 'frequency' | 'startDate' | 'endDate' | 'notes'
        >
      >
    ) => {
      if (patch.amountMinor !== undefined) {
        assertSafeIntegerMinor(patch.amountMinor, 'allowance amountMinor');
        if (patch.amountMinor <= 0) {
          notify('Allowance amount must be positive', 'error');
          return;
        }
      }
      if (patch.currency !== undefined && !isSupportedCurrency(patch.currency)) {
        notify('Only USD and KHR are supported', 'error');
        return;
      }
      const today = toLocalDateISO(new Date());

      setState((prev) => {
        const nextSources = prev.allowanceSources.map((src) =>
          src.id === id
            ? {
                ...src,
                ...patch,
                name: patch.name !== undefined ? patch.name.trim() : src.name,
                notes: patch.notes !== undefined ? patch.notes.trim() || undefined : src.notes,
                updatedAt: today,
              }
            : src
        );
        const synced = syncAllowanceSchedule(nextSources, prev.allowanceRecords, today);
        return {
          ...prev,
          allowanceSources: nextSources,
          allowanceRecords: synced.records,
        };
      });
      notify('Allowance source updated');
    },
    [notify]
  );

  const pauseAllowanceSource = useCallback(
    (id: string, pauseDate?: string) => {
      const today = pauseDate && parseISODateTuple(pauseDate) ? pauseDate : toLocalDateISO(new Date());
      setState((prev) => ({
        ...prev,
        allowanceSources: prev.allowanceSources.map((src) =>
          src.id === id
            ? {
                ...src,
                status: 'paused',
                pausedAt: today,
                updatedAt: today,
              }
            : src
        ),
      }));
      notify('Allowance schedule paused');
    },
    [notify]
  );

  const resumeAllowanceSource = useCallback(
    (id: string, restartDate: string) => {
      if (!parseISODateTuple(restartDate)) {
        notify('Select a valid restart date', 'error');
        return;
      }
      const today = toLocalDateISO(new Date());
      setState((prev) => {
        const target = prev.allowanceSources.find((s) => s.id === id);
        if (!target) return prev;
        if (restartDate < target.startDate) {
          notify('Restart date cannot be earlier than source start date', 'error');
          return prev;
        }
        const nextSources: AllowanceSource[] = prev.allowanceSources.map((src) =>
          src.id === id
            ? {
                ...src,
                status: 'active',
                pausedAt: undefined,
                resumedFromDate: restartDate,
                updatedAt: today,
              }
            : src
        );
        const synced = syncAllowanceSchedule(nextSources, prev.allowanceRecords, today);
        return {
          ...prev,
          allowanceSources: nextSources,
          allowanceRecords: synced.records,
        };
      });
      notify('Allowance resumed from selected restart date', 'success');
    },
    [notify]
  );

  const deleteAllowanceSource = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        allowanceSources: prev.allowanceSources.filter((src) => src.id !== id),
        // Preserve historical received/skipped records (sourceId -> null); remove pending unactioned expected rows for deleted source
        allowanceRecords: prev.allowanceRecords
          .filter((rec) => !(rec.sourceId === id && rec.status === 'expected'))
          .map((rec) => (rec.sourceId === id ? { ...rec, sourceId: null } : rec)),
      }));
      notify('Allowance source removed (history preserved)');
    },
    [notify]
  );

  const markAllowanceRecordReceived = useCallback(
    (recordId: string, receivedAmountMinor: number, receivedDate: string, notes?: string) => {
      assertSafeIntegerMinor(receivedAmountMinor, 'receivedAmountMinor');
      if (receivedAmountMinor <= 0 || !parseISODateTuple(receivedDate)) {
        notify('Received allowance requires a positive amount and valid date', 'error');
        return;
      }

      setState((prev) => ({
        ...prev,
        allowanceRecords: prev.allowanceRecords.map((rec) =>
          rec.id === recordId
            ? {
                ...rec,
                status: 'received',
                receivedAmountMinor,
                receivedDate,
                notes: notes !== undefined ? notes.trim() || undefined : rec.notes,
              }
            : rec
        ),
      }));
      notify('Allowance marked received', 'success');
    },
    [notify]
  );

  const markAllowanceRecordSkipped = useCallback(
    (recordId: string) => {
      setState((prev) => ({
        ...prev,
        allowanceRecords: prev.allowanceRecords.map((rec) =>
          rec.id === recordId
            ? {
                ...rec,
                status: 'skipped',
                receivedAmountMinor: null,
                receivedDate: null,
              }
            : rec
        ),
      }));
      notify('Occurrence skipped');
    },
    [notify]
  );

  const addManualAllowanceRecord = useCallback(
    (input: ManualAllowanceInput) => {
      assertSafeIntegerMinor(input.amountMinor, 'manual allowance amountMinor');
      if (
        !input.title.trim() ||
        input.amountMinor <= 0 ||
        !isSupportedCurrency(input.currency) ||
        !parseISODateTuple(input.date)
      ) {
        notify('Enter a valid allowance title, currency, amount, and date', 'error');
        return;
      }
      const id = makeId('alwman');
      const today = toLocalDateISO(new Date());
      const newRecord: AllowanceRecord = {
        id,
        sourceId: null,
        sourceNameSnapshot: input.title.trim(),
        currency: input.currency,
        periodKey: `manual:${id}`,
        scheduledDate: input.date,
        expectedAmountMinor: input.amountMinor,
        receivedAmountMinor: input.status === 'received' ? input.amountMinor : null,
        receivedDate: input.status === 'received' ? input.date : null,
        status: input.status,
        isManual: true,
        notes: input.notes?.trim() || undefined,
        createdAt: today,
      };
      setState((prev) => ({
        ...prev,
        allowanceRecords: [newRecord, ...prev.allowanceRecords],
      }));
      notify(
        input.status === 'received' ? 'Manual allowance recorded' : 'Expected allowance added',
        'success'
      );
    },
    [notify]
  );

  const deleteAllowanceRecord = useCallback(
    (recordId: string) => {
      setState((prev) => ({
        ...prev,
        allowanceRecords: prev.allowanceRecords.filter((rec) => rec.id !== recordId),
      }));
      notify('Allowance record deleted');
    },
    [notify]
  );

  // Inbox
  const addInboxItem = useCallback(
    (content: string, kind: InboxItemKind, tag?: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      const newItem: InboxItem = {
        id: makeId('inb'),
        content: trimmed,
        kind,
        status: 'unorganized',
        tag: tag?.trim() || undefined,
        createdAt: toLocalDateISO(new Date()),
      };
      setState((prev) => ({ ...prev, inbox: [newItem, ...prev.inbox] }));
      notify('Captured to Inbox', 'success');
    },
    [notify]
  );

  const updateInboxItem = useCallback((id: string, patch: Partial<InboxItem>) => {
    setState((prev) => ({
      ...prev,
      inbox: prev.inbox.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }, []);

  const deleteInboxItem = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        inbox: prev.inbox.filter((item) => item.id !== id),
      }));
      notify('Inbox item deleted');
    },
    [notify]
  );

  const convertInboxToTask = useCallback(
    (inboxId: string, priority: TaskItem['priority'] = 'medium', dueDate?: string) => {
      setState((prev) => {
        const target = prev.inbox.find((item) => item.id === inboxId);
        if (!target) return prev;
        const today = toLocalDateISO(new Date());
        const newTask: TaskItem = {
          id: makeId('task'),
          title: target.content,
          completed: false,
          priority,
          dueDate: dueDate || today,
          category: 'Personal',
          createdAt: today,
        };
        return {
          ...prev,
          tasks: [newTask, ...prev.tasks],
          inbox: prev.inbox.map((item) =>
            item.id === inboxId ? { ...item, status: 'organized' } : item
          ),
        };
      });
      notify('Converted to task', 'success');
    },
    [notify]
  );

  // Schedule
  const addScheduleEvent = useCallback(
    (event: Omit<ScheduleEvent, 'id'>) => {
      const newEvent: ScheduleEvent = {
        ...event,
        id: makeId('sch'),
      };
      setState((prev) => ({ ...prev, schedule: [...prev.schedule, newEvent] }));
      notify('Event scheduled', 'success');
    },
    [notify]
  );

  const deleteScheduleEvent = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        schedule: prev.schedule.filter((s) => s.id !== id),
      }));
      notify('Event removed');
    },
    [notify]
  );

  // Habits
  const toggleHabitDate = useCallback((habitId: string, dateISO: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => {
        if (h.id !== habitId) return h;
        const has = h.completedDates.includes(dateISO);
        return {
          ...h,
          completedDates: has
            ? h.completedDates.filter((d) => d !== dateISO)
            : [...h.completedDates, dateISO],
        };
      }),
    }));
  }, []);

  const addHabit = useCallback(
    (name: string, frequencyLabel: string, targetDaysPerWeek: number) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setState((prev) => ({
        ...prev,
        habits: [
          ...prev.habits,
          {
            id: makeId('hab'),
            name: trimmed,
            frequencyLabel: frequencyLabel.trim() || 'Daily',
            targetDaysPerWeek,
            completedDates: [],
          },
        ],
      }));
      notify('Habit added', 'success');
    },
    [notify]
  );

  const deleteHabit = useCallback(
    (habitId: string) => {
      setState((prev) => ({
        ...prev,
        habits: prev.habits.filter((h) => h.id !== habitId),
      }));
      notify('Habit removed');
    },
    [notify]
  );

  const importVerifiedBackup = useCallback(
    (rawJson: string): { ok: boolean; message: string } => {
      try {
        const parsed = JSON.parse(rawJson) as unknown;
        const report = validateCentraExportPayload(parsed, state.preferences);
        if (!report.valid || !report.normalizedState) {
          const msg = report.errors[0] || 'Invalid backup file';
          notify(msg, 'error');
          return { ok: false, message: msg };
        }
        lifeOSRepository.saveRollbackSnapshot(state);
        setHasRollback(true);

        const today = toLocalDateISO(new Date());
        const synced = syncAllowanceSchedule(
          report.normalizedState.allowanceSources,
          report.normalizedState.allowanceRecords,
          today
        );
        const finalState: LifeOSState = {
          ...report.normalizedState,
          allowanceRecords: synced.records,
        };

        setState(finalState);
        setMigrationNotice(null);
        const total =
          report.counts.tasks +
          report.counts.projects +
          report.counts.transactions +
          report.counts.allowanceSources +
          report.counts.allowanceRecords +
          report.counts.inbox +
          report.counts.schedule +
          report.counts.habits;
        const summary =
          report.duplicatesSkipped > 0
            ? `Imported ${total} records (${report.duplicatesSkipped} duplicates skipped)`
            : `Imported ${total} records`;
        notify(summary, 'success');
        return { ok: true, message: summary };
      } catch {
        const msg = 'Could not read JSON backup file';
        notify(msg, 'error');
        return { ok: false, message: msg };
      }
    },
    [state, notify]
  );

  const rollbackImport = useCallback(() => {
    const restored = lifeOSRepository.restoreRollbackSnapshot();
    if (!restored) {
      notify('No snapshot available', 'error');
      return;
    }
    setState(restored);
    setHasRollback(false);
    notify('Restored previous snapshot', 'success');
  }, [notify]);

  const resetAllData = useCallback(() => {
    lifeOSRepository.saveRollbackSnapshot(state);
    setHasRollback(true);
    const fresh = lifeOSRepository.resetState();
    setState(fresh);
    setHasPreV2Backup(lifeOSRepository.hasPreV2Backup());
    setMigrationNotice(null);
    notify('Sample data restored');
  }, [state, notify]);

  const getPreV2RawBackup = useCallback(() => {
    return lifeOSRepository.getPreV2RawBackup();
  }, []);

  return (
    <LifeOSContext.Provider
      value={{
        state,
        activeSection,
        setActiveSection,
        quickCaptureOpen,
        setQuickCaptureOpen,
        toasts,
        notify,
        dismissToast,
        toggleTheme,
        setTheme,
        updatePreferences,
        addTask,
        updateTask,
        toggleTask,
        deleteTask,
        addProject,
        updateProject,
        deleteProject,
        addTransaction,
        deleteTransaction,
        updateBudgetLimit,
        addAllowanceSource,
        updateAllowanceSource,
        pauseAllowanceSource,
        resumeAllowanceSource,
        deleteAllowanceSource,
        markAllowanceRecordReceived,
        markAllowanceRecordSkipped,
        addManualAllowanceRecord,
        deleteAllowanceRecord,
        addInboxItem,
        updateInboxItem,
        deleteInboxItem,
        convertInboxToTask,
        addScheduleEvent,
        deleteScheduleEvent,
        toggleHabitDate,
        addHabit,
        deleteHabit,
        hasRollback,
        hasPreV2Backup,
        migrationNotice,
        getPreV2RawBackup,
        importVerifiedBackup,
        rollbackImport,
        resetAllData,
      }}
    >
      {children}
    </LifeOSContext.Provider>
  );
}

export function useLifeOS(): LifeOSContextValue {
  const ctx = useContext(LifeOSContext);
  if (!ctx) {
    throw new Error('useLifeOS must be used within LifeOSProvider');
  }
  return ctx;
}
