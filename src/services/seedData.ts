import type { LifeOSState } from '../types/lifeos.ts';
import { syncAllowanceSchedule } from '../utils/allowanceSchedule.ts';

export function toLocalDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getRelativeDateISO(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toLocalDateISO(d);
}

export function createInitialSeedData(): LifeOSState {
  const today = getRelativeDateISO(0);
  const yesterday = getRelativeDateISO(-1);
  const twoDaysAgo = getRelativeDateISO(-2);
  const threeDaysAgo = getRelativeDateISO(-3);
  const fourDaysAgo = getRelativeDateISO(-4);
  const fiveDaysAgo = getRelativeDateISO(-5);
  const sevenDaysAgo = getRelativeDateISO(-7);
  const tomorrow = getRelativeDateISO(1);
  const plus2 = getRelativeDateISO(2);
  const plus3 = getRelativeDateISO(3);
  const plus5 = getRelativeDateISO(5);
  const plus8 = getRelativeDateISO(8);
  const plus12 = getRelativeDateISO(12);
  const plus21 = getRelativeDateISO(21);

  const allowanceSources: LifeOSState['allowanceSources'] = [
    {
      id: 'alwsrc-1',
      name: 'Monthly Living Allowance',
      amountMinor: 35000, // $350.00
      currency: 'USD',
      frequency: 'monthly',
      startDate: fourDaysAgo,
      status: 'active',
      notes: 'Monthly USD stipend',
      createdAt: fourDaysAgo,
      updatedAt: fourDaysAgo,
    },
    {
      id: 'alwsrc-2',
      name: 'Weekly Meal & Transit Allowance',
      amountMinor: 60000, // ៛60,000
      currency: 'KHR',
      frequency: 'weekly',
      startDate: sevenDaysAgo,
      status: 'active',
      notes: 'Weekly local KHR spending allowance',
      createdAt: sevenDaysAgo,
      updatedAt: sevenDaysAgo,
    },
  ];

  const initialAllowanceRecords: LifeOSState['allowanceRecords'] = [
    {
      id: `alwrec-alwsrc-2-${sevenDaysAgo}`,
      sourceId: 'alwsrc-2',
      sourceNameSnapshot: 'Weekly Meal & Transit Allowance',
      currency: 'KHR',
      periodKey: sevenDaysAgo,
      scheduledDate: sevenDaysAgo,
      expectedAmountMinor: 60000,
      receivedAmountMinor: 60000,
      receivedDate: sevenDaysAgo,
      status: 'received',
      isManual: false,
      createdAt: sevenDaysAgo,
    },
  ];

  const syncedAllowances = syncAllowanceSchedule(
    allowanceSources,
    initialAllowanceRecords,
    today
  );

  return {
    version: 2,
    preferences: {
      displayName: 'Alex Mercer',
      email: 'alex@centra.app',
      roleLabel: 'Product & Systems Design',
      theme: 'light',
      currency: 'USD',
      weekStartsOnMonday: true,
    },
    projects: [
      {
        id: 'proj-1',
        name: 'CENTRA Workspace Architecture',
        description:
          'Design and build the web foundation with modular local storage and clean schema contracts.',
        status: 'Active',
        progress: 68,
        deadline: plus12,
        area: 'Systems',
        updatedAt: today,
      },
      {
        id: 'proj-2',
        name: 'Distributed Systems Thesis',
        description:
          'Final benchmark suite and paper draft evaluating consensus latency under intermittent mobile edge connections.',
        status: 'Active',
        progress: 50,
        deadline: plus21,
        area: 'Academic',
        updatedAt: yesterday,
      },
      {
        id: 'proj-3',
        name: 'Q1 Personal Financial Audit',
        description:
          'Consolidate recurring subscriptions, rebalance emergency reserve, and establish automated category limits.',
        status: 'Planning',
        progress: 25,
        deadline: plus8,
        area: 'Finance',
        updatedAt: twoDaysAgo,
      },
      {
        id: 'proj-4',
        name: 'Minimalist Workspace Ergonomics',
        description:
          'Calibrate monitor lighting, cable routing, and standing desk posture intervals for deep work sessions.',
        status: 'Completed',
        progress: 100,
        deadline: yesterday,
        area: 'Environment',
        updatedAt: yesterday,
      },
    ],
    tasks: [
      {
        id: 'task-1',
        title: 'Finalize CENTRA repository schema contract',
        notes: 'Ensure task and transaction models map cleanly to future REST endpoints.',
        completed: false,
        priority: 'high',
        dueDate: today,
        category: 'Work',
        projectId: 'proj-1',
        createdAt: twoDaysAgo,
      },
      {
        id: 'task-2',
        title: 'Submit CS-410 Raft consensus lab report',
        notes: 'Verify packet loss graphs and attach Appendix B traces.',
        completed: false,
        priority: 'high',
        dueDate: tomorrow,
        category: 'Academic',
        projectId: 'proj-2',
        createdAt: threeDaysAgo,
      },
      {
        id: 'task-3',
        title: 'Review December recurring software subscriptions',
        notes: 'Cancel unused cloud test instances before renewal cycle.',
        completed: false,
        priority: 'medium',
        dueDate: plus2,
        category: 'Finance',
        projectId: 'proj-3',
        createdAt: yesterday,
      },
      {
        id: 'task-4',
        title: 'Draft weekly reading notes on human-computer interaction',
        completed: true,
        priority: 'medium',
        dueDate: today,
        category: 'Academic',
        createdAt: threeDaysAgo,
      },
      {
        id: 'task-5',
        title: 'Schedule dental checkup for late December',
        completed: false,
        priority: 'low',
        dueDate: plus5,
        category: 'Health',
        createdAt: yesterday,
      },
      {
        id: 'task-6',
        title: 'Prepare responsive breakpoint review checklist',
        completed: true,
        priority: 'medium',
        dueDate: yesterday,
        category: 'Work',
        projectId: 'proj-1',
        createdAt: fourDaysAgo,
      },
      {
        id: 'task-7',
        title: 'Outline Q1 savings allocation targets',
        completed: false,
        priority: 'medium',
        dueDate: plus3,
        category: 'Finance',
        projectId: 'proj-3',
        createdAt: today,
      },
    ],
    transactions: [
      {
        id: 'tx-1',
        title: 'Research Fellowship Stipend',
        amountMinor: 285000,
        currency: 'USD',
        type: 'income',
        category: 'Income',
        date: fiveDaysAgo,
        account: 'ABA Bank USD',
      },
      {
        id: 'tx-2',
        title: 'Design Advisory Retainer',
        amountMinor: 140000,
        currency: 'USD',
        type: 'income',
        category: 'Income',
        date: twoDaysAgo,
        account: 'ABA Bank USD',
      },
      {
        id: 'tx-3',
        title: 'Monthly Studio Rent',
        amountMinor: 145000,
        currency: 'USD',
        type: 'expense',
        category: 'Housing',
        date: fiveDaysAgo,
        account: 'ABA Bank USD',
      },
      {
        id: 'tx-4',
        title: 'Supermarket Groceries',
        amountMinor: 6480,
        currency: 'USD',
        type: 'expense',
        category: 'Food & Dining',
        date: today,
        account: 'ABA Card',
      },
      {
        id: 'tx-5',
        title: 'Brown Coffee — Iced Latte',
        amountMinor: 14000,
        currency: 'KHR',
        type: 'expense',
        category: 'Food & Dining',
        date: today,
        account: 'ABA KHQR',
      },
      {
        id: 'tx-6',
        title: 'Linear & Cloud Hosting',
        amountMinor: 2800,
        currency: 'USD',
        type: 'expense',
        category: 'Software & Tools',
        date: yesterday,
        account: 'ABA Card',
      },
      {
        id: 'tx-7',
        title: 'PassApp City Rides',
        amountMinor: 18500,
        currency: 'KHR',
        type: 'expense',
        category: 'Transport',
        date: yesterday,
        account: 'ABA KHQR',
      },
      {
        id: 'tx-8',
        title: 'MIT Press — Systems Monograph',
        amountMinor: 4250,
        currency: 'USD',
        type: 'expense',
        category: 'Books & Study',
        date: threeDaysAgo,
        account: 'ABA Card',
      },
      {
        id: 'tx-9',
        title: 'Gym & Recovery Pass',
        amountMinor: 3500,
        currency: 'USD',
        type: 'expense',
        category: 'Health',
        date: fourDaysAgo,
        account: 'ABA Card',
      },
      {
        id: 'tx-10',
        title: 'Bistro Dinner',
        amountMinor: 5420,
        currency: 'USD',
        type: 'expense',
        category: 'Food & Dining',
        date: yesterday,
        account: 'ABA Card',
      },
      {
        id: 'tx-11',
        title: 'Local Market Fresh Produce',
        amountMinor: 45000,
        currency: 'KHR',
        type: 'expense',
        category: 'Food & Dining',
        date: twoDaysAgo,
        account: 'Cash KHR',
      },
    ],
    budgets: [
      { category: 'Housing', currency: 'USD', monthlyLimitMinor: 150000 },
      { category: 'Food & Dining', currency: 'USD', monthlyLimitMinor: 45000 },
      { category: 'Transport', currency: 'USD', monthlyLimitMinor: 15000 },
      { category: 'Software & Tools', currency: 'USD', monthlyLimitMinor: 12000 },
      { category: 'Books & Study', currency: 'USD', monthlyLimitMinor: 15000 },
      { category: 'Health', currency: 'USD', monthlyLimitMinor: 20000 },
      { category: 'Other', currency: 'USD', monthlyLimitMinor: 20000 },
      { category: 'Food & Dining', currency: 'KHR', monthlyLimitMinor: 400000 },
      { category: 'Transport', currency: 'KHR', monthlyLimitMinor: 150000 },
      { category: 'Other', currency: 'KHR', monthlyLimitMinor: 200000 },
    ],
    allowanceSources,
    allowanceRecords: syncedAllowances.records,
    inbox: [
      {
        id: 'inb-1',
        content: 'Add keyboard shortcut Cmd+K for quick capture across all CENTRA views',
        kind: 'idea',
        status: 'unorganized',
        tag: 'CENTRA',
        createdAt: today,
      },
      {
        id: 'inb-2',
        content: 'Ask Prof. Chen about extending simulation dataset to 50 nodes before Friday',
        kind: 'reminder',
        status: 'unorganized',
        tag: 'Academic',
        createdAt: today,
      },
      {
        id: 'inb-3',
        content: 'Compare index fund expense ratios before Q1 contribution adjustment',
        kind: 'note',
        status: 'unorganized',
        tag: 'Finance',
        createdAt: yesterday,
      },
      {
        id: 'inb-4',
        content: 'Telegram bot command idea: /spend 12.50 coffee to log expense in 2 seconds',
        kind: 'idea',
        status: 'organized',
        tag: 'Phase 2',
        createdAt: threeDaysAgo,
      },
    ],
    schedule: [
      {
        id: 'sch-1',
        title: 'Morning Deep Work — Systems Architecture',
        date: today,
        startTime: '09:00',
        endTime: '11:00',
        location: 'Home Studio',
        category: 'Deep Work',
      },
      {
        id: 'sch-2',
        title: 'CS-410 Distributed Systems Seminar',
        date: today,
        startTime: '13:00',
        endTime: '14:30',
        location: 'Gates Hall 204',
        category: 'Academic',
      },
      {
        id: 'sch-3',
        title: 'Weekly Financial Ledger Review',
        date: today,
        startTime: '16:30',
        endTime: '17:15',
        location: 'Personal OS',
        category: 'Personal',
      },
      {
        id: 'sch-4',
        title: 'Thesis Advisor Check-in',
        date: tomorrow,
        startTime: '10:30',
        endTime: '11:15',
        location: 'Room 412',
        category: 'Academic',
      },
      {
        id: 'sch-5',
        title: 'Evening 5K Run',
        date: tomorrow,
        startTime: '18:00',
        endTime: '18:45',
        location: 'Waterfront',
        category: 'Personal',
      },
      {
        id: 'sch-6',
        title: 'Design Critique & Sprint Planning',
        date: plus2,
        startTime: '14:00',
        endTime: '15:00',
        location: 'Remote',
        category: 'Meeting',
      },
    ],
    courses: [
      {
        id: 'crs-1',
        code: 'CS-410',
        title: 'Distributed Systems & Consensus',
        instructor: 'Prof. Elena Chen',
        credits: 4,
        currentGrade: 'A',
        schedule: 'Mon / Wed · 13:00–14:30',
        nextDeliverable: 'Raft Consensus Lab Report',
        nextDueDate: tomorrow,
      },
      {
        id: 'crs-2',
        code: 'DES-322',
        title: 'Information Architecture & Tools for Thought',
        instructor: 'Prof. Marcus Vance',
        credits: 3,
        currentGrade: 'A-',
        schedule: 'Tue / Thu · 10:00–11:30',
        nextDeliverable: 'Spatial Canvas Critique',
        nextDueDate: plus5,
      },
      {
        id: 'crs-3',
        code: 'ECON-215',
        title: 'Behavioral Economics & Decision Models',
        instructor: 'Dr. Priya Nair',
        credits: 3,
        currentGrade: 'A',
        schedule: 'Thu · 14:00–16:30',
        nextDeliverable: 'Risk Preference Problem Set 4',
        nextDueDate: plus8,
      },
    ],
    habits: [
      {
        id: 'hab-1',
        name: 'Deep work block (90 min)',
        frequencyLabel: 'Daily target',
        targetDaysPerWeek: 6,
        completedDates: [fiveDaysAgo, fourDaysAgo, threeDaysAgo, yesterday, today],
      },
      {
        id: 'hab-2',
        name: 'Log daily expenses',
        frequencyLabel: 'Every evening',
        targetDaysPerWeek: 7,
        completedDates: [fiveDaysAgo, fourDaysAgo, twoDaysAgo, yesterday, today],
      },
      {
        id: 'hab-3',
        name: 'Strength or 5K run',
        frequencyLabel: '4x per week',
        targetDaysPerWeek: 4,
        completedDates: [fourDaysAgo, twoDaysAgo, yesterday],
      },
      {
        id: 'hab-4',
        name: 'Zero-inbox triage',
        frequencyLabel: 'Weekdays',
        targetDaysPerWeek: 5,
        completedDates: [fiveDaysAgo, threeDaysAgo, yesterday],
      },
    ],
  };
}
