import React, { useState } from 'react';
import { Modal } from '../ui/Modal';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Button } from '../ui/Button';
import { FieldLabel, Input, Select, Textarea } from '../ui/FormControls';
import { useLifeOS } from '../../context/LifeOSContext';
import {
  CurrencyCode,
  ExpenseCategory,
  InboxItemKind,
  TaskCategory,
  TaskPriority,
  TransactionType,
} from '../../types/lifeos';
import { toLocalDateISO } from '../../services/seedData';
import { parseMoneyInputToMinor } from '../../utils/money';

type CaptureMode = 'inbox' | 'task' | 'transaction';

export function QuickCaptureModal() {
  const {
    quickCaptureOpen,
    setQuickCaptureOpen,
    addInboxItem,
    addTask,
    addTransaction,
    setActiveSection,
  } = useLifeOS();

  const [mode, setMode] = useState<CaptureMode>('inbox');
  const today = toLocalDateISO(new Date());

  const [inboxContent, setInboxContent] = useState('');
  const [inboxKind, setInboxKind] = useState<InboxItemKind>('idea');
  const [inboxTag, setInboxTag] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskCategory, setTaskCategory] = useState<TaskCategory>('Personal');
  const [taskDue, setTaskDue] = useState(today);

  const [txTitle, setTxTitle] = useState('');
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>('USD');
  const [txAmount, setTxAmount] = useState('');
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txCategory, setTxCategory] = useState<ExpenseCategory>('Food & Dining');
  const [txError, setTxError] = useState<string | null>(null);

  const handleClose = () => {
    setTxError(null);
    setQuickCaptureOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'inbox') {
      if (!inboxContent.trim()) return;
      addInboxItem(inboxContent, inboxKind, inboxTag);
      setInboxContent('');
      setInboxTag('');
      handleClose();
      return;
    }

    if (mode === 'task') {
      if (!taskTitle.trim()) return;
      addTask({
        title: taskTitle.trim(),
        completed: false,
        priority: taskPriority,
        category: taskCategory,
        dueDate: taskDue || today,
      });
      setTaskTitle('');
      handleClose();
      return;
    }

    if (mode === 'transaction') {
      setTxError(null);
      if (!txTitle.trim()) {
        setTxError('Enter a description.');
        return;
      }
      const parsed = parseMoneyInputToMinor(txAmount, txCurrency);
      if (!parsed.ok) {
        setTxError(parsed.error);
        return;
      }
      addTransaction({
        title: txTitle.trim(),
        amountMinor: parsed.minor,
        currency: txCurrency,
        type: txType,
        category: txType === 'income' ? 'Income' : txCategory,
        date: today,
        account:
          txType === 'income'
            ? txCurrency === 'KHR'
              ? 'ABA Bank KHR'
              : 'ABA Bank USD'
            : txCurrency === 'KHR'
              ? 'ABA KHQR'
              : 'ABA Card',
      });
      setTxTitle('');
      setTxAmount('');
      handleClose();
    }
  };

  return (
    <Modal
      open={quickCaptureOpen}
      onClose={handleClose}
      title="Quick Capture"
      subtitle="Cmd/Ctrl + K"
    >
      <div className="mb-5">
        <SegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { value: 'inbox', label: 'Inbox Note' },
            { value: 'task', label: 'Task' },
            { value: 'transaction', label: 'Transaction' },
          ]}
        />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'inbox' && (
          <>
            <div>
              <FieldLabel>Note</FieldLabel>
              <Textarea
                rows={3}
                autoFocus
                value={inboxContent}
                onChange={(e) => setInboxContent(e.target.value)}
                placeholder="Idea, note, or reminder..."
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FieldLabel>Type</FieldLabel>
                <Select
                  value={inboxKind}
                  onChange={(e) => setInboxKind(e.target.value as InboxItemKind)}
                >
                  <option value="idea">Idea</option>
                  <option value="note">Note</option>
                  <option value="reminder">Reminder</option>
                </Select>
              </div>
              <div>
                <FieldLabel>Tag</FieldLabel>
                <Input
                  type="text"
                  value={inboxTag}
                  onChange={(e) => setInboxTag(e.target.value)}
                  placeholder="Optional"
                />
              </div>
            </div>
          </>
        )}

        {mode === 'task' && (
          <>
            <div>
              <FieldLabel>Title</FieldLabel>
              <Input
                type="text"
                autoFocus
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <FieldLabel>Priority</FieldLabel>
                <Select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </Select>
              </div>
              <div>
                <FieldLabel>Category</FieldLabel>
                <Select
                  value={taskCategory}
                  onChange={(e) => setTaskCategory(e.target.value as TaskCategory)}
                >
                  <option value="Personal">Personal</option>
                  <option value="Work">Work</option>
                  <option value="Academic">Academic</option>
                  <option value="Finance">Finance</option>
                  <option value="Health">Health</option>
                </Select>
              </div>
              <div>
                <FieldLabel>Due Date</FieldLabel>
                <Input
                  type="date"
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                />
              </div>
            </div>
          </>
        )}

        {mode === 'transaction' && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <FieldLabel>Currency</FieldLabel>
                <Select
                  value={txCurrency}
                  onChange={(e) => {
                    setTxCurrency(e.target.value as CurrencyCode);
                    setTxError(null);
                  }}
                >
                  <option value="USD">USD ($)</option>
                  <option value="KHR">KHR (៛)</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <FieldLabel>Description</FieldLabel>
                <Input
                  type="text"
                  autoFocus
                  value={txTitle}
                  onChange={(e) => setTxTitle(e.target.value)}
                  placeholder="Merchant or source"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <FieldLabel>Amount</FieldLabel>
                <Input
                  type="text"
                  inputMode={txCurrency === 'KHR' ? 'numeric' : 'decimal'}
                  value={txAmount}
                  onChange={(e) => {
                    setTxAmount(e.target.value);
                    setTxError(null);
                  }}
                  placeholder={txCurrency === 'KHR' ? '15000' : '0.00'}
                  className="font-mono tabular-nums"
                />
              </div>
              <div>
                <FieldLabel>Type</FieldLabel>
                <Select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as TransactionType)}
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </Select>
              </div>
              {txType === 'expense' && (
                <div>
                  <FieldLabel>Category</FieldLabel>
                  <Select
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value as ExpenseCategory)}
                  >
                    <option value="Food & Dining">Food & Dining</option>
                    <option value="Housing">Housing</option>
                    <option value="Transport">Transport</option>
                    <option value="Software & Tools">Software & Tools</option>
                    <option value="Books & Study">Books & Study</option>
                    <option value="Health">Health</option>
                    <option value="Other">Other</option>
                  </Select>
                </div>
              )}
            </div>
            {txError && (
              <p className="text-[12px] text-red-600 dark:text-red-400">{txError}</p>
            )}
          </>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => {
              handleClose();
              setActiveSection(
                mode === 'inbox' ? 'inbox' : mode === 'task' ? 'tasks' : 'finance'
              );
            }}
            className="text-[12px] text-[var(--accent)] hover:underline underline-offset-4 cursor-pointer"
          >
            Open {mode === 'inbox' ? 'Inbox' : mode === 'task' ? 'Tasks' : 'Finance'}
          </button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={handleClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
