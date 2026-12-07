import { AnimatePresence, motion } from 'motion/react';
import { Check, Info, X } from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';

export function ToastViewport() {
  const { toasts, dismissToast } = useLifeOS();

  return (
    <div
      className="fixed bottom-16 lg:bottom-5 right-4 sm:right-6 z-50 flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] dark:bg-[#38383A] border border-[var(--border-subtle)] shadow-[var(--shadow-modal)] text-xs font-medium text-[var(--text-primary)]"
          >
            {toast.tone === 'success' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <Info className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            )}
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="ml-1 p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
