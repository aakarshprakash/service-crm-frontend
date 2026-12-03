import { AlertTriangle, Check, ImageIcon, X } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { date, money } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CashSummary } from '@/lib/types';
import { Button } from '@/components/ui';
import { StatusBadge } from '@/components/domain';
import type { ClaimToDecide } from '@/pages/expenses/ExpenseClaimsPage';

export interface Decision {
  claim: ClaimToDecide;
  action: 'approve' | 'reject';
}

type Claim = CashSummary['expense_claims'][number];

/** Totals of the claims paid from the collected cash, split by whether the office has decided them. */
export function claimTotals(summary: CashSummary) {
  const claims = summary.expense_claims ?? [];
  const pending = claims.filter((c) => c.status === 'pending');
  return {
    pending,
    pendingTotal: pending.reduce((n, c) => n + c.amount, 0),
    approvedTotal: claims.filter((c) => c.status === 'approved').reduce((n, c) => n + c.amount, 0),
  };
}

/**
 * The expense claims paid from the collected cash. The office approves or rejects every pending one before it
 * closes on a technician's behalf or takes the cash in, so those come first, with the buttons to decide them.
 */
export function CashExpenseList({ summary, closeId, onDecide }: { summary: CashSummary; closeId: number | null; onDecide: (d: Decision) => void }) {
  const { can } = useAuth();
  const claims = summary.expense_claims ?? [];
  if (!claims.length) return null;
  const { pending, pendingTotal } = claimTotals(summary);
  const decided = claims.filter((c) => c.status !== 'pending');
  const canDecide = can('expenses.manage');

  const toDecide = (c: Claim): ClaimToDecide => ({
    id: c.id,
    claim_date: c.claim_date,
    amount: c.amount,
    paid_from: 'cash_in_hand',
    description: c.description,
    receipt_url: c.receipt_url ?? null,
    cash_close_id: closeId,
    user: summary.technician,
    category: c.category ? { id: 0, name: c.category } : null,
  });

  const row = (c: Claim) => (
    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-slate-900">{c.category ?? 'Expense'}</p>
        <p className="text-xs text-slate-500">
          {[date(c.claim_date), c.call_id, c.description].filter(Boolean).join(' · ')}
          {c.receipt_url && (
            <a href={c.receipt_url} target="_blank" rel="noopener noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 text-brand-700 hover:underline">
              <ImageIcon className="h-3 w-3" aria-hidden /> Receipt
            </a>
          )}
        </p>
      </div>
      <StatusBadge status={c.status} />
      <span className="tabular-nums text-slate-900">{money(c.amount)}</span>
      {c.status === 'pending' && canDecide && (
        <div className="flex gap-1">
          <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => onDecide({ claim: toDecide(c), action: 'approve' })}>
            Approve
          </Button>
          <Button size="sm" variant="ghost" className="text-red-600" aria-label={`Reject the ${money(c.amount)} claim`} onClick={() => onDecide({ claim: toDecide(c), action: 'reject' })}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-3 text-sm">
      {!!pending.length && (
        <div className="overflow-hidden rounded-lg border border-amber-300">
          <p className="flex gap-2 bg-amber-50 px-3 py-2 text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              <strong>
                {pending.length === 1 ? 'An expense claim' : `${pending.length} expense claims`} of {money(pendingTotal)} {pending.length === 1 ? 'is' : 'are'} waiting for approval.
              </strong>{' '}
              {summary.technician.name} paid {pending.length === 1 ? 'it' : 'them'} from the collected cash. {canDecide ? 'Approve or reject' : 'Ask an accountant to approve or reject'} before taking the cash: an approved claim is taken off the
              amount, a rejected one stays to be handed over.
            </span>
          </p>
          <ul className="divide-y divide-amber-100 border-t border-amber-200">{pending.map(row)}</ul>
        </div>
      )}
      {!!decided.length && (
        <div className={cn('overflow-hidden rounded-lg border border-slate-200')}>
          <p className="border-b border-slate-100 bg-slate-50 px-3 py-2 font-medium text-slate-700">Approved expenses paid from the cash</p>
          <ul className="divide-y divide-slate-100">{decided.map(row)}</ul>
        </div>
      )}
    </div>
  );
}
