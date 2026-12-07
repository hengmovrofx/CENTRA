export type NavSection =
  | 'overview'
  | 'academic'
  | 'tasks'
  | 'calendar'
  | 'finance'
  | 'projects'
  | 'inbox'
  | 'habits'
  | 'assistant'
  | 'settings';

export type CurrencyCode = 'USD' | 'KHR';

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskCategory = 'Personal' | 'Work' | 'Academic' | 'Finance' | 'Health';

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  completed: boolean;
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD
  category: TaskCategory;
  projectId?: string;
  createdAt: string;
}

export type ProjectStatus = 'Active' | 'Planning' | 'On Hold' | 'Completed';

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  progress: number; // 0-100 (or derived if linked tasks exist, with manual override option)
  deadline: string; // YYYY-MM-DD
  area: string;
  updatedAt: string;
}

export type TransactionType = 'income' | 'expense';
export type ExpenseCategory =
  | 'Housing'
  | 'Food & Dining'
  | 'Transport'
  | 'Software & Tools'
  | 'Books & Study'
  | 'Health'
  | 'Other';

export interface TransactionItem {
  id: string;
  title: string;
  /** Integer minor units: USD cents or whole KHR Riel */
  amountMinor: number;
  currency: CurrencyCode;
  type: TransactionType;
  category: ExpenseCategory | 'Income';
  date: string; // YYYY-MM-DD
  account: string;
  notes?: string;
}

export interface BudgetCategoryLimit {
  category: ExpenseCategory;
  currency: CurrencyCode;
  /** Integer minor units: USD cents or whole KHR Riel */
  monthlyLimitMinor: number;
}

export type AllowanceFrequency = 'daily' | 'weekly' | 'monthly' | 'one_time';
export type AllowanceSourceStatus = 'active' | 'paused';
export type AllowanceRecordStatus = 'expected' | 'received' | 'skipped';

export interface AllowanceSource {
  id: string;
  name: string;
  /** Integer minor units: USD cents or whole KHR Riel */
  amountMinor: number;
  currency: CurrencyCode;
  frequency: AllowanceFrequency;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  status: AllowanceSourceStatus;
  pausedAt?: string; // YYYY-MM-DD
  /** Explicitly selected restart date when resumed; prevents backfilling missed paused occurrences */
  resumedFromDate?: string; // YYYY-MM-DD
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AllowanceRecord {
  id: string;
  /** Null for manual allowance entries or historical records whose source was deleted */
  sourceId: string | null;
  sourceNameSnapshot: string;
  currency: CurrencyCode;
  /** Deterministic schedule key for source deduplication (or manual-<id>) */
  periodKey: string;
  scheduledDate: string; // YYYY-MM-DD
  /** Integer minor units: expected amount (equals receivedAmountMinor for manual received entries if not preset) */
  expectedAmountMinor: number;
  /** Positive integer minor units iff status === 'received'; otherwise null */
  receivedAmountMinor: number | null;
  /** YYYY-MM-DD iff status === 'received'; otherwise null */
  receivedDate: string | null;
  status: AllowanceRecordStatus;
  isManual: boolean;
  notes?: string;
  createdAt: string;
}

export type InboxItemKind = 'idea' | 'note' | 'reminder';
export type InboxItemStatus = 'unorganized' | 'organized' | 'archived';

export interface InboxItem {
  id: string;
  content: string;
  kind: InboxItemKind;
  status: InboxItemStatus;
  tag?: string;
  createdAt: string;
}

export interface ScheduleEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  location?: string;
  category: 'Deep Work' | 'Academic' | 'Meeting' | 'Personal';
}

export interface AcademicCourse {
  id: string;
  code: string;
  title: string;
  instructor: string;
  credits: number;
  currentGrade: string;
  schedule: string;
  nextDeliverable: string;
  nextDueDate: string; // YYYY-MM-DD
}

export interface HabitItem {
  id: string;
  name: string;
  frequencyLabel: string;
  targetDaysPerWeek: number;
  completedDates: string[]; // YYYY-MM-DD[]
}

export type ThemeMode = 'light' | 'dark';

export interface UserPreferences {
  displayName: string;
  email: string;
  roleLabel: string;
  theme: ThemeMode;
  currency: CurrencyCode;
  weekStartsOnMonday: boolean;
}

export interface LifeOSState {
  version: number;
  preferences: UserPreferences;
  tasks: TaskItem[];
  projects: ProjectItem[];
  transactions: TransactionItem[];
  budgets: BudgetCategoryLimit[];
  allowanceSources: AllowanceSource[];
  allowanceRecords: AllowanceRecord[];
  inbox: InboxItem[];
  schedule: ScheduleEvent[];
  courses: AcademicCourse[];
  habits: HabitItem[];
}
