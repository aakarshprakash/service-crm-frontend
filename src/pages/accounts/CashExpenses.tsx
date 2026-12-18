import { useState } from 'react';
import { Link } from 'react-router';
import { Check, ImageIcon, Minus, Pencil, Plus, Trash2, Undo2, X } from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { date, money, totalsByMethod } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CashAdvanceRow, CashSummary } from '@/lib/types';
import { Badge, Button } from '@/components/ui';
import { MethodLabel } from '@/components/domain';
import type { ClaimToDecide } from '@/pages/expenses/claimDialogs';
import { WalletNote } from '@/pages/expenses/WalletNote';
import { DeleteExpenseDialog, ExpenseDialog } from '@/pages/expenses/ExpensesPage';

export interface Decision {
  claim: ClaimToDecide;
  action: 'approve' | 'reject';
}

type Claim = CashSummary['expense_claims'][number];
type OfficeExpense = NonNullable<CashSummary['office_expenses']>[number];

export interface OfficeChange {
  expense: OfficeExpense;
  action: 'edit' | 'delete';
}

/** Edit or delete an expense the office entered for them, with the same form as the Expenses page. */
export function OfficeChangeDialog({ change: { expense, action }, onClose }: { change: OfficeChange; onClose: () => void }) {
  const row = { ...expense, category: expense.category && expense.expense_category_id ? { id: expense.expense_category_id, name: expense.category } : null };
  return action === 'edit' ? <ExpenseDialog expense={row} onClose={onClose} /> : <DeleteExpenseDialog expense={row} onClose={onClose} />;
}

const sum = (rows: { amount: number }[]) => rows.reduce((n, r) => n + r.amount, 0);

/** Totals of their expense claims, split by whether the office has decided them. */
export function claimTotals(summary: CashSummary) {
  const claims = summary.expense_claims ?? [];
  const pending = claims.filter((c) => c.status === 'pending');
  return {
    pending,
    pendingTotal: sum(pending),
    // What the office entered for them comes off their cash like an approved claim.
    approvedTotal: sum(claims.filter((c) => c.status === 'approved')) + sum(summary.office_expenses ?? []),
  };
}

interface Handlers {
  summary: CashSummary;
  closeId: number | null;
  onDecide: (d: Decision) => void;
  onRevert: (claim: ClaimToDecide) => void;
  /** Remove a payment entered by mistake (only one no close has taken in). */
  onRemoveAdvance?: (a: CashAdvanceRow) => void;
  onOfficeChange?: (c: OfficeChange) => void;
  folds: Folds;
}

/** Whether there is anything to list beside the totals; the popup widens to two columns when there is. */
export function hasSettlementDetails(summary?: CashSummary) {
  return !!summary && !!(summary.payments?.length || summary.expense_claims?.length || summary.office_expenses?.length || summary.advance_rows?.length);
}

/**
 * The settlement popup's layout. With details to show, the totals and the entry fields sit on the left, staying
 * in view while the details scroll on the right. On a narrow screen everything stacks: totals, details, fields.
 * The same elements are rendered either way, so a field keeps focus when the details arrive.
 */
export function SettlementLayout({ totals, details, fields }: { totals: React.ReactNode; details: React.ReactNode; fields?: React.ReactNode }) {
  const wide = !!details;
  return (
    <div className={cn('flex flex-col gap-4', wide && 'lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-x-8')}>
      <div className={cn('contents', wide && 'lg:sticky lg:top-0 lg:-m-1 lg:flex lg:max-h-[calc(92vh-11rem)] lg:flex-col lg:gap-4 lg:overflow-y-auto lg:p-1')}>
        <div className="order-1 shrink-0 space-y-4">{totals}</div>
        <div className="order-3 shrink-0 space-y-4 empty:hidden">{fields}</div>
      </div>
      {wide && <div className="order-2 min-w-0">{details}</div>}
    </div>
  );
}

export interface SlipLine {
  label: string;
  amount: number;
  minus?: boolean;
  /** Shown for information, not counted yet (expenses still to approve or reject). */
  pending?: boolean;
}

/** The slip's expense lines: approved ones come off the amount; those pending approval are shown but not counted. */
export function expenseLines(approved: number, pending: number): SlipLine[] {
  return [
    ...(approved ? [{ label: 'Expenses approved', amount: approved, minus: true }] : []),
    ...(pending ? [{ label: 'Expenses pending approval (not taken off yet)', amount: pending, pending: true }] : []),
  ];
}

/**
 * The cash slip: how the amount is arrived at, line by line, and below the tear line what actually changes hands:
 * what to take from them, or what the office owes them.
 */
export function CashSlip({ name, lines, expected, undecided, note, owedHint }: { name: string; lines: SlipLine[]; expected: number; undecided: number; note?: SlipLine; owedHint?: string }) {
  const owes = !undecided && expected < 0;
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 text-sm">
      <dl className="space-y-1.5 bg-slate-50 px-5 py-4">
        {lines.map((l) => (
          <Line key={l.label} {...l} />
        ))}
      </dl>
      <div className={cn('border-t-2 border-dashed border-slate-300 px-5 py-4', owes && 'bg-amber-50')} aria-live="polite">
        <p className="text-slate-600">{owes ? `Office owes ${name}` : !undecided && !expected ? `Nothing to take from ${name}` : `Take from ${name}`}</p>
        {undecided ? (
          <p className="mt-1 text-base font-semibold text-amber-800">
            Decide {undecided === 1 ? 'their expense' : `their ${undecided} expenses`} first
          </p>
        ) : (
          <p className={cn('mt-0.5 text-3xl font-semibold tabular-nums tracking-tight', owes ? 'text-amber-900' : 'text-navy-900')}>{money(Math.abs(expected))}</p>
        )}
        {owes && <p className="mt-1 text-amber-900">{owedHint ?? 'Nothing to take. Pay them now, or carry it forward to their next hand-over.'}</p>}
        {note && (
          <dl className="mt-3 border-t border-slate-100 pt-2">
            <Line {...note} />
          </dl>
        )}
      </div>
    </div>
  );
}

function Line({ label, amount, minus, pending }: SlipLine) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={pending ? 'text-amber-800' : 'text-slate-600'}>{label}</dt>
      <dd className={cn('shrink-0 tabular-nums', pending ? 'text-amber-800' : minus ? 'text-red-700' : 'text-slate-900')}>
        {minus ? '− ' : ''}
        {money(amount)}
      </dd>
    </div>
  );
}

/**
 * Everything behind a technician's settlement, in the popup where it is settled. Their expenses come first (one
 * waiting changes the amount), then what the office paid them, then the receipts for reference.
 */
export function SettlementDetails(props: Handlers) {
  return (
    <div className="space-y-4 text-sm">
      <TotalExpenses summary={props.summary} />
      <ClaimList {...props} />
      <OfficeExpenseList summary={props.summary} folds={props.folds} onChange={props.onOfficeChange} />
      <PaidList summary={props.summary} folds={props.folds} onRemove={props.onRemoveAdvance} />
      <TotalCollected summary={props.summary} />
      <ReceiptList summary={props.summary} folds={props.folds} />
    </div>
  );
}

/** Approved expenses plus what the office entered for them, as one pill above both: the total that comes off their cash. Shown once there are two kinds to add up. */
function TotalExpenses({ summary }: { summary: CashSummary }) {
  if (!summary.office_expenses?.length) return null;
  return (
    <p className="px-3">
      <Badge tone="red">
        Total expenses<strong className="tabular-nums">{money(claimTotals(summary).approvedTotal)}</strong>
      </Badge>
    </p>
  );
}

/** Everything received from customers as one pill above the list of receipts. */
function TotalCollected({ summary }: { summary: CashSummary }) {
  const rows = summary.payments ?? [];
  if (!rows.length) return null;
  return (
    <p className="px-3">
      <Badge tone="green">
        Total collected <strong className="tabular-nums">{money(sum(rows))}</strong>
      </Badge>
    </p>
  );
}

/** The hand-over amount, or what the office owes when they spent more than they held. */
export function DueAmount({ expected }: { expected: number }) {
  if (expected >= 0) return <>{money(expected)}</>;
  return <span className="text-amber-800">Nothing · office owes {money(-expected)}</span>;
}

/** One set of columns for every row, so amounts and buttons line up from section to section. */
const ROW = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_6.5rem_9.5rem]';
const AMOUNT = 'text-right font-medium tabular-nums text-slate-900';
const ACTIONS = 'col-span-2 flex items-center justify-end gap-1 empty:hidden sm:col-span-1 sm:empty:flex';

/**
 * Which sections of the popup are open. Held by the screen that owns the popup, because the popup is taken down
 * while an expense is decided or edited, and what was open should still be open afterwards.
 */
export function useFolds(open: string[] = []) {
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => Object.fromEntries(open.map((id) => [id, true])));
  return { chosen, set: (id: string, open: boolean) => setChosen((s) => ({ ...s, [id]: open })) };
}

type Folds = ReturnType<typeof useFolds>;

interface SectionProps {
  id: string;
  folds: Folds;
  title: string;
  total: string;
  hint?: string;
  /** Stays visible while the section is closed. */
  summary?: React.ReactNode;
  startOpen?: boolean;
  /** Money going out of their cash reads red, money coming in green. */
  tone?: 'red' | 'green';
  children: React.ReactNode;
}

const SECTION_TONE = {
  red: { border: 'border-red-600', text: 'text-red-700' },
  green: { border: 'border-emerald-600', text: 'text-emerald-700' },
  none: { border: 'border-navy-900', text: 'text-navy-900' },
};

function Section({ id, folds, title, total, hint, summary, startOpen = false, tone, children }: SectionProps) {
  const open = folds.chosen[id] ?? startOpen;
  const Icon = open ? Minus : Plus;
  const colour = SECTION_TONE[tone ?? 'none'];
  return (
    <section>
      <div className={`border-b-2 px-3 pb-2 ${colour.border}`}>
        <h3 className={`text-sm font-semibold ${colour.text}`}>
          <button type="button" aria-expanded={open} onClick={() => folds.set(id, !open)} className="flex w-full items-center justify-between gap-4 rounded py-1 text-left">
            <span className="inline-flex items-center gap-2">
              <Icon className="h-4 w-4 shrink-0 text-brand-700" aria-hidden />
              {title}
            </span>
            <span className="shrink-0 tabular-nums">{total}</span>
          </button>
        </h3>
        {open && hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
        {summary}
      </div>
      {open && <ul className="divide-y divide-slate-100">{children}</ul>}
    </section>
  );
}

const METHOD_TONE = { cash: 'green', upi: 'violet', cheque: 'amber', bank_transfer: 'sky' } as const;

function MethodBadge({ method, amount }: { method: string; amount?: number }) {
  return (
    <Badge tone={METHOD_TONE[method as keyof typeof METHOD_TONE] ?? 'blue'}>
      <MethodLabel method={method} />
      {amount !== undefined && <strong className="tabular-nums">{money(amount)}</strong>}
    </Badge>
  );
}

function ReceiptList({ summary, folds }: { summary: CashSummary; folds: Folds }) {
  const rows = summary.payments ?? [];
  if (!rows.length) return null;
  return (
    <Section
      id="received"
      folds={folds}
      tone="green"
      title={`Money received (${rows.length})`}
      total={money(sum(rows))}
      hint={rows.some((p) => p.method !== 'cash' && p.method !== 'cheque') ? 'Only cash and cheques are handed over. UPI and bank payments are listed to check.' : undefined}
      summary={
        <p className="mt-1.5 flex flex-wrap gap-1.5">
          {totalsByMethod(rows).map(([method, amount]) => (
            <MethodBadge key={method} method={method} amount={amount} />
          ))}
        </p>
      }
    >
      {rows.map((p) => (
        <li key={p.id} className={ROW}>
          <div className="min-w-0">
            <p className="truncate text-slate-900">{p.customer ?? p.invoice_number ?? 'Receipt'}</p>
            <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>{date(p.paid_at)}</span>
              {p.call_id && <NewTab to={p.job_id ? `/jobs/${p.job_id}` : null}>{p.call_id}</NewTab>}
              {p.receipt_number && <NewTab to={p.invoice_id ? `/invoices/${p.invoice_id}` : null}>{p.receipt_number}</NewTab>}
            </p>
          </div>
          <span className={AMOUNT}>{money(p.amount)}</span>
          <span className="col-span-2 sm:col-span-1 sm:text-right">
            <MethodBadge method={p.method} />
          </span>
        </li>
      ))}
    </Section>
  );
}

function toDecide(summary: CashSummary, c: Claim, closeId: number | null): ClaimToDecide {
  return {
    id: c.id,
    claim_date: c.claim_date,
    // The decision is on the whole bill, not only the part in this hand-over.
    amount: c.claim_amount ?? c.amount,
    wallet_amount: c.wallet_amount,
    paid_from: 'cash_in_hand',
    description: c.description,
    receipt_url: c.receipt_url ?? null,
    cash_close_id: closeId,
    user: summary.technician,
    category: c.category ? { id: 0, name: c.category } : null,
  };
}

function ClaimRow({ claim: c, target, onDecide, onRevert }: { claim: Claim; target: ClaimToDecide } & Pick<Handlers, 'onDecide' | 'onRevert'>) {
  const { can } = useAuth();
  const canDecide = can('expenses.manage');
  const waiting = c.status === 'pending';
  return (
    <li className={cn(ROW, waiting && 'bg-amber-50/70')}>
      <div className="min-w-0">
        <p className="text-slate-900">{c.category ?? 'Expense'}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
          <span>{date(c.claim_date)}</span>
          {c.paid_by && (
            <span>
              Paid by <MethodLabel method={c.paid_by} />
            </span>
          )}
          {c.call_id && <NewTab to={c.job_id ? `/jobs/${c.job_id}` : null}>{c.call_id}</NewTab>}
          <NewTab to={`/accounts/expense-claims?claim=${c.id}&status=all`}>Open claim</NewTab>
          {c.receipt_url ? (
            <a href={c.receipt_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
              <ImageIcon className="h-3 w-3" aria-hidden /> Receipt
            </a>
          ) : (
            <span>No receipt photo</span>
          )}
        </p>
        {c.description && <p className="mt-0.5 text-xs text-slate-600">{c.description}</p>}
        <WalletNote claim={target} className="mt-0.5" />
      </div>
      <span className={AMOUNT}>{money(c.amount)}</span>
      <div className={ACTIONS}>
        {waiting ? (
          canDecide ? (
            <>
              <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => onDecide({ claim: target, action: 'approve' })}>
                Approve
              </Button>
              <Button size="sm" variant="ghost" className="text-red-600" title="Reject" aria-label={`Reject the ${money(c.amount)} claim`} onClick={() => onDecide({ claim: target, action: 'reject' })}>
                <X className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <span className="text-xs font-medium text-amber-800">Waiting for approval</span>
          )
        ) : (
          <>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-accent-700">
              <Check className="h-3.5 w-3.5" aria-hidden /> Approved
            </span>
            {canDecide && (
              <Button size="sm" variant="ghost" icon={<Undo2 className="h-3.5 w-3.5" />} onClick={() => onRevert(target)}>
                Revert
              </Button>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** A heading inside a section's list: "Pending approval (4)  ₹1,447.00". */
function GroupHeading({ label, count, amount, tone }: { label: string; count: number; amount: number; tone: 'amber' | 'green' }) {
  return (
    <li className={cn('flex items-center justify-between gap-4 px-3 pb-1.5 pt-3 text-xs font-semibold uppercase tracking-wide', tone === 'amber' ? 'text-amber-800' : 'text-accent-700')}>
      <span>
        {label} ({count})
      </span>
      <span className="tabular-nums">{money(amount)}</span>
    </li>
  );
}

/**
 * Their expenses in two groups: those pending approval first, so they are in view without scrolling, then those approved.
 * Only approved ones come off the hand-over. (Rejected claims are not sent.)
 */
function ClaimList({ summary, closeId, folds, onDecide, onRevert }: Handlers) {
  const all = summary.expense_claims ?? [];
  if (!all.length) return null;
  const pending = all.filter((c) => c.status === 'pending');
  const approved = all.filter((c) => c.status !== 'pending');
  const waiting = sum(pending);
  // The section starts closed; the split shows on its header. Once opened to decide one, it stays open.
  const decide = (d: Decision) => {
    folds.set('expenses', true);
    onDecide(d);
  };
  return (
    <Section
      id="expenses"
      folds={folds}
      tone="red"
      title={`Expenses (${all.length})`}
      total={money(sum(all))}
      hint="Only approved expenses come off what they hand over."
      summary={
        <p className="mt-1.5 flex flex-wrap gap-1.5">
          <Badge tone="green">
            Approved <strong className="tabular-nums">{money(sum(approved))}</strong>
          </Badge>
          <Badge tone="amber">
            Pending approval <strong className="tabular-nums">{money(waiting)}</strong>
          </Badge>
        </p>
      }
    >
      {pending.length > 0 && <GroupHeading label="Pending approval" count={pending.length} amount={waiting} tone="amber" />}
      {pending.map((c) => (
        <ClaimRow key={c.id} claim={c} target={toDecide(summary, c, closeId)} onDecide={decide} onRevert={onRevert} />
      ))}
      {approved.length > 0 && <GroupHeading label="Approved" count={approved.length} amount={sum(approved)} tone="green" />}
      {approved.map((c) => (
        <ClaimRow key={c.id} claim={c} target={toDecide(summary, c, closeId)} onDecide={decide} onRevert={onRevert} />
      ))}
    </Section>
  );
}

/** What the office entered on Expenses for this technician. Listed so it isn't approved or paid a second time. */
function OfficeExpenseList({ summary, folds, onChange }: { summary: CashSummary; folds: Folds; onChange?: (c: OfficeChange) => void }) {
  const rows = summary.office_expenses ?? [];
  if (!rows.length) return null;
  return (
    <Section id="entered" folds={folds} tone="red" title={`Entered on Expenses for them (${rows.length})`} total={money(sum(rows))} hint="Paid to them out of their cash, so these come off what they hand over, like their bills.">
      {rows.map((e) => (
        <li key={e.id} className={ROW}>
          <div className="min-w-0">
            <p className="text-slate-900">{e.category ?? 'Expense'}</p>
            <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>{date(e.expense_date)}</span>
              {e.paid_to && <span>{e.paid_to}</span>}
              {e.description && <span>{e.description}</span>}
            </p>
          </div>
          <span className={AMOUNT}>{money(e.amount)}</span>
          <div className={ACTIONS}>
            <span className="text-xs text-slate-500">
              <MethodLabel method={e.payment_method} />
            </span>
            {onChange && !e.locked && (
              <>
                <Button size="sm" variant="ghost" title="Edit" aria-label={`Edit the ${money(e.amount)} expense`} onClick={() => onChange({ expense: e, action: 'edit' })}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="ghost" className="text-red-600" title="Delete" aria-label={`Delete the ${money(e.amount)} expense`} onClick={() => onChange({ expense: e, action: 'delete' })}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </>
            )}
          </div>
        </li>
      ))}
    </Section>
  );
}

const PAID_METHOD: Record<CashAdvanceRow['method'], string> = { cash: 'Cash', upi: 'UPI', bank_transfer: 'Bank transfer', cheque: 'Cheque' };

/** Money the office paid them, for job expenses or to settle what it owed: it counts on their balance. */
function PaidList({ summary, folds, onRemove }: { summary: CashSummary; folds: Folds; onRemove?: (a: CashAdvanceRow) => void }) {
  const rows = summary.advance_rows ?? [];
  if (!rows.length) return null;
  return (
    <Section id="paid" folds={folds} title={`Paid to ${summary.technician.name} (${rows.length})`} total={money(sum(rows))} hint="Added to what they hold. Their expenses come off it.">
      {rows.map((a) => (
        <li key={a.id} className={ROW}>
          <div className="min-w-0">
            <p className="text-slate-900">{a.note || 'Paid by the office'}</p>
            <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>{date(a.given_on)}</span>
              {a.given_by && <span>by {a.given_by}</span>}
              {a.reference_no && <span>{a.reference_no}</span>}
            </p>
          </div>
          <span className={AMOUNT}>{money(a.amount)}</span>
          <div className={ACTIONS}>
            <span className="text-xs text-slate-500">{PAID_METHOD[a.method]}</span>
            {onRemove && !a.in_close && (
              <Button size="sm" variant="ghost" className="text-red-600" title="Remove" aria-label={`Remove the ${money(a.amount)} payment`} onClick={() => onRemove(a)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </li>
      ))}
    </Section>
  );
}

/** Bills of theirs still waiting, those their office wallet pays included. */
export function waitingAmounts(summary: CashSummary) {
  return [
    ...(summary.expense_claims ?? []).filter((c) => c.status === 'pending').map((c) => c.claim_amount ?? c.amount),
    ...(summary.wallet?.rows ?? []).filter((r) => r.status === 'pending').map((r) => r.claim_amount ?? r.amount),
  ];
}

function NewTab({ to, children }: { to: string | null; children: React.ReactNode }) {
  if (!to) return <span>{children}</span>;
  return (
    <Link to={to} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">
      {children}
    </Link>
  );
}
