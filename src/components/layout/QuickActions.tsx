import { lazy, Suspense, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Inbox, MapPinned, Plus, Receipt, Store, Wrench } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { cn } from '@/lib/utils';

// The expense form opens over whatever page is on screen; its code loads only when it is first used.
const ExpenseDialog = lazy(() => import('@/pages/expenses/ExpensesPage').then((m) => ({ default: m.ExpenseDialog })));

/**
 * Each action keeps the colour its kind of work has elsewhere in the app: service in blue, leads in violet,
 * money in green and money out red (as in the daily register). Full class names, so Tailwind keeps them.
 */
const TONES = {
  service: { icon: 'bg-brand-50 text-brand-700', hover: 'hover:bg-brand-50/70 focus-visible:bg-brand-50/70', key: 'text-brand-700' },
  lead: { icon: 'bg-violet-50 text-violet-700', hover: 'hover:bg-violet-50/70 focus-visible:bg-violet-50/70', key: 'text-violet-700' },
  moneyIn: { icon: 'bg-emerald-50 text-emerald-700', hover: 'hover:bg-emerald-50/70 focus-visible:bg-emerald-50/70', key: 'text-emerald-700' },
  moneyOut: { icon: 'bg-red-50 text-red-700', hover: 'hover:bg-red-50/70 focus-visible:bg-red-50/70', key: 'text-red-700' },
} as const;

interface Action {
  key: string;
  /** Pressed while the menu is open, picks this action. */
  letter: string;
  label: string;
  hint: string;
  icon: ReactNode;
  tone?: keyof typeof TONES;
  run: () => void;
}

/**
 * "+ New" in the top bar. Things to create sit in a 2 × 2 pad, service work above money; pages to open
 * (the technician report) sit below as plain links. Only actions the person may do are shown.
 */
export function QuickActions() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [expense, setExpense] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  const go = (to: string) => () => navigate(to);
  const create = [
    can('jobs.manage') && { key: 'job', letter: 'J', label: t('quick.job'), hint: t('quick.jobHint'), icon: <Wrench className="h-[18px] w-[18px]" />, tone: 'service', run: go('/jobs/new') },
    can('enquiries.manage') && { key: 'enquiry', letter: 'Q', label: t('quick.enquiry'), hint: t('quick.enquiryHint'), icon: <Inbox className="h-[18px] w-[18px]" />, tone: 'lead', run: go('/enquiries?new=1') },
    can('billing.walkin') && { key: 'bill', letter: 'B', label: t('quick.bill'), hint: t('quick.billHint'), icon: <Store className="h-[18px] w-[18px]" />, tone: 'moneyIn', run: go('/invoices/walk-in/new') },
    can('expenses.manage') && { key: 'expense', letter: 'E', label: t('quick.expense'), hint: t('quick.expenseHint'), icon: <Receipt className="h-[18px] w-[18px]" />, tone: 'moneyOut', run: () => setExpense(true) },
  ].filter(Boolean) as Action[];
  const open_ = [
    can('reports.view') && { key: 'report', letter: 'R', label: t('quick.techReport'), hint: t('quick.techReportHint'), icon: <MapPinned className="h-4 w-4" />, run: go('/reports?report=technician-jobs') },
  ].filter(Boolean) as Action[];
  const all = [...create, ...open_];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    // Keyboard users land on the first action.
    requestAnimationFrame(() => items.current[0]?.focus());
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!all.length) return null;

  const pick = (a: Action) => {
    setOpen(false);
    a.run();
  };
  const dismiss = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  // Arrows move through the actions in reading order; Home / End jump; a shown letter picks its action.
  const onKeyDown = (e: ReactKeyboardEvent) => {
    const at = items.current.findIndex((el) => el === document.activeElement);
    const move = (i: number) => items.current[(i + all.length) % all.length]?.focus();
    if (e.key === 'Escape') return dismiss();
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') return (e.preventDefault(), move(at + 1));
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') return (e.preventDefault(), move(at - 1));
    if (e.key === 'Home') return (e.preventDefault(), move(0));
    if (e.key === 'End') return (e.preventDefault(), move(all.length - 1));
    if (e.key === 'Tab') return setOpen(false);
    const byLetter = !e.ctrlKey && !e.metaKey && !e.altKey && all.find((a) => a.letter === e.key.toUpperCase());
    if (byLetter) {
      e.preventDefault();
      pick(byLetter);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('quick.open')}
        className="flex h-9 items-center gap-1 rounded-lg bg-brand-600 px-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
      >
        <Plus className={cn('h-4 w-4 transition-transform', open && 'rotate-45')} />
        <span className="hidden sm:inline">{t('quick.new')}</span>
        <ChevronDown className={cn('hidden h-3.5 w-3.5 opacity-80 transition-transform sm:block', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t('quick.open')}
          onKeyDown={onKeyDown}
          // Phones: full width under the top bar (the button isn't at the screen's edge). Larger screens: under the button.
          className="fixed inset-x-4 top-16 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lift animate-fade-in sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[28rem]"
        >
          {create.length > 0 && (
            <div className={cn('grid gap-1 p-1.5', create.length > 1 && 'sm:grid-cols-2')}>
              {create.map((a, i) => {
                const tone = TONES[a.tone ?? 'service'];
                return (
                  <button
                    key={a.key}
                    ref={(el) => {
                      items.current[i] = el;
                    }}
                    type="button"
                    role="menuitem"
                    aria-keyshortcuts={a.letter}
                    onClick={() => pick(a)}
                    className={cn('group relative flex items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500', tone.hover)}
                  >
                    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', tone.icon)}>{a.icon}</span>
                    <span className="min-w-0 flex-1 pr-4">
                      <span className="block text-sm font-semibold leading-5 text-slate-900">{a.label}</span>
                      <span className="mt-0.5 block text-xs leading-4 text-slate-500">{a.hint}</span>
                    </span>
                    <kbd className={cn('absolute right-2.5 top-2.5 hidden font-sans text-[11px] font-semibold opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block', tone.key)}>
                      {a.letter}
                    </kbd>
                  </button>
                );
              })}
            </div>
          )}
          {open_.map((a, j) => (
            <button
              key={a.key}
              ref={(el) => {
                items.current[create.length + j] = el;
              }}
              type="button"
              role="menuitem"
              aria-keyshortcuts={a.letter}
              onClick={() => pick(a)}
              className="group flex w-full items-center gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-left transition-colors hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
            >
              <span className="text-slate-400 group-hover:text-slate-600">{a.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-800">{a.label}</span>
                <span className="block truncate text-xs text-slate-500">{a.hint}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden />
            </button>
          ))}
        </div>
      )}
      {expense && (
        <Suspense fallback={null}>
          <ExpenseDialog expense={null} onClose={() => setExpense(false)} />
        </Suspense>
      )}
    </div>
  );
}
