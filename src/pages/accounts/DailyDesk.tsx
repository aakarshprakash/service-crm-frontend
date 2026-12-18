import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Building2, Check, ChevronRight, ExternalLink, HandCoins, ImageIcon, Landmark, Plus, ReceiptText, UserRound, X } from 'lucide-react';
import { api, type Envelope, type Paginated } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money, toMajor, toMinor, today } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CashClose, CashSummary, ExpenseClaim } from '@/lib/types';
import { Avatar, Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { AddExpenseDialog, DecideDialog, RevertClaimDialog, type ClaimToDecide } from '@/pages/expenses/claimDialogs';
import { WalletNote } from '@/pages/expenses/WalletNote';
import { NoteCounter } from './NoteCounter';
import { PAY_KEYS } from './PayTechnicianDialog';
import { WalletDayCard } from './Wallet';
import { CashSlip, OfficeChangeDialog, SettlementDetails, SettlementLayout, claimTotals, expenseLines, hasSettlementDetails, useFolds, waitingAmounts, type Decision, type OfficeChange } from './CashExpenses';

const SHOWN = 3;

/** A handover as the list gives it: whether it is the technician's latest, which holds the cash to take in. */
type Handover = CashClose & { is_latest?: boolean; latest_close_date?: string | null };
interface Later {
  date: string;
  /** That later day is also waiting to be checked. */
  waiting: boolean;
}

/**
 * The top of the daily register: what is waiting for the accountant today, each with its action right here.
 * Technicians' cash handovers to count and take in, and staff expense claims to approve.
 */
export function DailyDesk() {
  const { can } = useAuth();
  // Enough to see each technician's latest waiting day: cash can only be taken in against the latest one.
  const handovers = useQuery({
    queryKey: ['cash-closes', { status: 'submitted', per_page: '50' }],
    queryFn: () => api.get<Paginated<Handover>>('/accounts/cash-close', { status: 'submitted', per_page: 50 }),
    enabled: can('cash.verify'),
  });
  // Oldest first, the order they should be checked in.
  const waiting = [...(handovers.data?.data ?? [])].sort((a, b) => a.close_date.localeCompare(b.close_date) || a.id - b.id);
  // An older day's cash travels with the technician's latest handover: it is taken in there, not here.
  const laterOf = (c: Handover): Later | null =>
    c.is_latest === false && c.latest_close_date ? { date: c.latest_close_date, waiting: waiting.some((o) => o.technician_id === c.technician_id && o.close_date === c.latest_close_date) } : null;
  const claims = useQuery({
    queryKey: ['expense-claims', { status: 'pending', per_page: String(SHOWN) }],
    queryFn: () => api.get<Paginated<ExpenseClaim> & { meta: { pending_count?: number; pending_amount?: number } }>('/expense-claims', { status: 'pending', per_page: SHOWN }),
    enabled: can('expenses.manage'),
  });
  const [taking, setTaking] = useState<Handover | null>(null);
  const [deciding, setDeciding] = useState<{ claim: ExpenseClaim; action: 'approve' | 'reject' } | null>(null);

  const showHandovers = can('cash.verify');
  const showClaims = can('expenses.manage');
  if (!showHandovers && !showClaims) return null;
  const handoverCount = handovers.data?.meta.total ?? 0;
  const claimCount = claims.data?.meta.pending_count ?? claims.data?.meta.total ?? 0;
  const loading = (showHandovers && handovers.isLoading) || (showClaims && claims.isLoading);

  if (!loading && !handoverCount && !claimCount) {
    return (
      <p className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2 text-sm text-emerald-900 print:hidden">
        <Check className="h-4 w-4 shrink-0" aria-hidden />
        Nothing waiting for you: every handover from technicians is checked{showClaims ? ' and every staff claim is decided' : ''}.
      </p>
    );
  }

  return (
    <section aria-label="Waiting for you" className={cn('mb-3 grid gap-3 print:hidden', showHandovers && showClaims && 'lg:grid-cols-2 lg:items-start')}>
      {showHandovers && (
        <DeskCard
          icon={<HandCoins className="h-4 w-4" />}
          title="Cash from technicians to check"
          count={handoverCount}
          empty="Every handover is checked."
          loading={handovers.isLoading}
          more={{ to: '/accounts/cash-close', label: handoverCount > SHOWN ? `See all ${handoverCount}` : 'All handovers' }}
        >
          {waiting.slice(0, SHOWN).map((c) => {
            const diff = c.amount_confirmed - Math.max(0, c.expected_in_hand);
            return (
              <li key={c.id} className="flex items-center gap-3 px-4 py-2">
                <Avatar name={c.technician?.name ?? '?'} className="hidden h-7 w-7 sm:inline-flex" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{c.technician?.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {date(c.close_date)} ·{' '}
                    {c.expected_in_hand < 0 && !c.amount_confirmed ? (
                      <span className="font-medium text-amber-800">office owes {money(-c.expected_in_hand)}</span>
                    ) : (
                      <>
                        hands over <span className="font-medium tabular-nums text-slate-700">{money(c.amount_confirmed)}</span>
                      </>
                    )}
                    {diff !== 0 && <span className={cn('ml-1 font-medium', diff < 0 ? 'text-red-700' : 'text-amber-700')}>({money(Math.abs(diff))} {diff < 0 ? 'short' : 'extra'})</span>}
                  </p>
                </div>
                <Button size="sm" onClick={() => setTaking(c)}>
                  {c.expected_in_hand < 0 && !c.amount_confirmed ? 'Settle' : <>Count &amp; take</>}
                </Button>
              </li>
            );
          })}
        </DeskCard>
      )}
      {showClaims && (
        <DeskCard
          icon={<ReceiptText className="h-4 w-4" />}
          title="Staff expense claims to approve"
          count={claimCount}
          total={claims.data?.meta.pending_amount}
          empty="No claims are waiting."
          loading={claims.isLoading}
          more={{ to: '/accounts/expense-claims', label: claimCount > SHOWN ? `See all ${claimCount}` : 'All claims', newTab: true }}
        >
          {claims.data?.data.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">
                  <Link to={`/accounts/expense-claims?claim=${c.id}&status=all`} target="_blank" rel="noopener noreferrer" title="Open the claim in a new tab" className="hover:text-brand-700 hover:underline">
                    {c.user?.name} · <span className="tabular-nums">{money(c.amount)}</span>
                    <ExternalLink className="ml-1 inline h-3 w-3 text-slate-400" aria-hidden />
                  </Link>
                </p>
                <p className="truncate text-xs text-slate-500">
                  {[c.category?.name, date(c.claim_date)].filter(Boolean).join(' · ')}
                  {c.receipt_url && (
                    <a href={c.receipt_url} target="_blank" rel="noopener noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 text-brand-700 hover:underline">
                      <ImageIcon className="h-3 w-3" aria-hidden /> Receipt
                    </a>
                  )}
                </p>
                <WalletNote claim={c} />
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => setDeciding({ claim: c, action: 'approve' })}>
                  Approve
                </Button>
                <Button size="sm" variant="ghost" className="text-red-600" aria-label={`Reject ${c.user?.name}'s claim`} onClick={() => setDeciding({ claim: c, action: 'reject' })}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </DeskCard>
      )}
      {taking && <TakeCashDialog close={taking} later={laterOf(taking)} onClose={() => setTaking(null)} />}
      {deciding && <DecideDialog claim={deciding.claim} action={deciding.action} onClose={() => setDeciding(null)} />}
    </section>
  );
}

function DeskCard({ icon, title, count, total, empty, loading, more, children }: {
  icon: React.ReactNode; title: string; count: number; total?: number; empty: string; loading: boolean; more: { to: string; label: string; newTab?: boolean }; children: React.ReactNode;
}) {
  return (
    <div className={cn('overflow-hidden rounded-2xl border bg-white shadow-card', count ? 'border-amber-300' : 'border-slate-200')}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-navy-900">
          <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md', count ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500')}>{icon}</span>
          <span className="leading-tight">{title}</span>
          {count > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-900">{count}</span>}
          {!!total && <span className="hidden font-medium tabular-nums text-slate-600 sm:inline">{money(total)}</span>}
        </h2>
        <Link to={more.to} {...(more.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-brand-700 hover:underline">
          {more.label} {more.newTab ? <ExternalLink className="ml-0.5 h-3 w-3" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
        </Link>
      </div>
      {loading ? (
        <div className="space-y-2 p-3">
          <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ) : count ? (
        <ul className="divide-y divide-slate-100">{children}</ul>
      ) : (
        <p className="px-4 py-3 text-sm text-slate-500">{empty}</p>
      )}
    </div>
  );
}

type Destination = 'office' | 'bank' | 'keep';
/** When the office owes them: pay it now, or leave it on their balance for the next handover. */
type Settle = 'cash' | 'bank' | 'carry';

/**
 * Checking a handover and taking the cash in, in one go: count what the technician hands over, then say
 * where it went (the office drawer or the bank). Before, these were two steps on two screens.
 */
export function TakeCashDialog({ close: given, later, onClose }: { close: CashClose; later?: Later | null; onClose: () => void }) {
  // The claims taken off this handover. Rejecting one here changes the amount, so the fresh close wins over the one passed in.
  const day = given.close_date.slice(0, 10);
  const summary = useQuery({
    queryKey: ['cash-summary', String(given.technician_id), day],
    queryFn: () => api.get<Envelope<CashSummary>>('/accounts/cash-summary', { technician_id: given.technician_id, date: day }).then((r) => r.data),
  });
  const close: CashClose = { ...given, ...(summary.data?.close?.id === given.id ? summary.data.close : null) };
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const [revertingClaim, setRevertingClaim] = useState<ClaimToDecide | null>(null);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<OfficeChange | null>(null);
  const folds = useFolds();
  const { can } = useAuth();
  const [counted, setCounted] = useState(toMajor(close.amount_confirmed) || '0');
  const [remarks, setRemarks] = useState('');
  // A later day is still waiting: its handover carries this day's cash, so the cash is taken in with that one.
  const [dest, setDest] = useState<Destination>(later ? 'keep' : 'office');
  const [reference, setReference] = useState('');
  const [settle, setSettle] = useState<Settle>('cash');
  const [bankMethod, setBankMethod] = useState<'upi' | 'bank_transfer' | 'cheque'>('upi');
  // Below zero there is nothing to hand over; counting nothing must not read as "extra".
  const due = Math.max(0, close.expected_in_hand);
  const diff = toMinor(counted) - due;
  const m = useApiMutation(
    async () => {
      const verified = await api.patch<Envelope<CashClose>>(`/accounts/cash-close/${close.id}/verify`, { amount_verified: toMinor(counted), discrepancy_remarks: remarks || null });
      const left = verified.data.closing_balance;
      if (left < 0 && !later) {
        if (settle === 'carry') return { message: `Checked. ${money(-left)} carried forward to ${name}’s next handover.` };
        try {
          await api.post('/accounts/advances', {
            technician_id: close.technician_id,
            cash_close_id: close.id,
            amount: -left,
            given_on: today(),
            method: settle === 'cash' ? 'cash' : bankMethod,
            reference_no: settle === 'bank' ? reference.trim() || null : null,
            note: `Settled what the office owed for ${date(day)}`,
          });
        } catch (e) {
          return { message: `Handover checked. The payment wasn’t saved: ${e instanceof Error ? e.message : 'pay them from the register'}` };
        }
        return { message: `Checked. Paid ${name} ${money(-left)}.` };
      }
      if (dest === 'keep' || left <= 0) return { message: 'Handover checked.' };
      try {
        await api.post(`/accounts/cash-close/${close.id}/deposit`, { amount: left, deposited_to: dest, reference_no: dest === 'bank' ? reference : null, deposit_date: today() });
      } catch (e) {
        // The count is saved; only taking the cash in failed (for example, a later handover holds it).
        return { message: `Handover checked. The cash wasn’t taken in: ${e instanceof Error ? e.message : 'try again from the handover'}` };
      }
      return { message: dest === 'office' ? `Checked. ${money(left)} is now in the office cash.` : `Checked. ${money(left)} recorded as paid into the bank.` };
    },
    { invalidate: [...PAY_KEYS, ['cash-close', String(close.id)]], toastValidation: false, onSuccess: onClose },
  );
  // The cash is taken in only once every expense of theirs is decided (the server refuses before that).
  const claims = summary.data ? claimTotals(summary.data) : null;
  const undecided = !!claims?.pending.length;
  // They spent more than they held: nothing to take, the office settles the rest or carries it forward.
  const owed = !undecided && !later ? Math.max(0, -close.expected_in_hand) : 0;
  const needsRef = owed ? settle === 'bank' && !reference.trim() : dest === 'bank' && !reference.trim();
  const name = close.technician?.name ?? 'the technician';
  const spent = claims ? claims.approvedTotal : close.total_expenses;
  const wide = hasSettlementDetails(summary.data);

  return (
    <>
    {deciding && <DecideDialog claim={deciding.claim} action={deciding.action} onClose={() => setDeciding(null)} />}
    {revertingClaim && <RevertClaimDialog claim={revertingClaim} onClose={() => setRevertingClaim(null)} />}
    {adding && summary.data && (
      <AddExpenseDialog technician={summary.data.technician} day={day} closeId={close.id} waiting={waitingAmounts(summary.data)} wallet={summary.data.wallet?.now.available} onClose={() => setAdding(false)} />
    )}
    {changing && <OfficeChangeDialog change={changing} onClose={() => setChanging(null)} />}
    <Modal
      open={!deciding && !revertingClaim && !adding && !changing}
      onClose={onClose}
      title={`Cash from ${close.technician?.name ?? 'technician'}`}
      size={wide ? '2xl' : 'md'}
      description={`Handover of ${date(close.close_date)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={m.isPending}
            disabled={undecided || needsRef || (diff !== 0 && !remarks.trim())}
            title={undecided ? 'Approve or reject the pending expense claims first' : undefined}
            onClick={() => m.mutate(undefined)}
          >
            {owed ? (settle === 'carry' ? 'Save and carry forward' : `Save and pay ${money(owed)}`) : dest === 'keep' ? 'Save the count' : 'Save and take the cash'}
          </Button>
        </>
      }
    >
      <SettlementLayout
        totals={
          <>
            <CashSlip
              name={close.technician?.name ?? 'the technician'}
              lines={[
                { label: 'Carried from before', amount: close.opening_balance },
                { label: 'Cash and cheques collected', amount: close.total_cash_collected + close.total_cheque_collected },
                ...(close.total_advances ? [{ label: 'Paid by the office', amount: close.total_advances }] : []),
                ...expenseLines(spent ?? 0, claims?.pendingTotal ?? 0),
              ]}
              expected={close.expected_in_hand}
              undecided={claims?.pending.length ?? 0}
              owedHint="Nothing to take. Pay them now, or carry it forward to their next handover."
              note={{ label: 'Technician says', amount: close.amount_confirmed }}
            />
            {/* A later handover already carries this day's cash, so this one is no longer changed. */}
            {!later && summary.data && can('expenses.manage') && (
              <Button variant="secondary" className="w-full" icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
                Add expense
              </Button>
            )}
            {close.technician_remarks && <p className="text-sm text-slate-600">Technician’s note: “{close.technician_remarks}”</p>}
            {!!summary.data?.after_close && (
              <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
                They collected another <strong>{money(summary.data.after_close)}</strong> after handing over. Don’t count it here: it comes with their next handover.
              </p>
            )}
            <WalletDayCard wallet={summary.data?.wallet} />
          </>
        }
        details={
          wide && (
            <SettlementDetails
              summary={summary.data!}
              closeId={close.id}
              onDecide={setDeciding}
              onRevert={setRevertingClaim}
              onOfficeChange={can('expenses.manage') ? setChanging : undefined}
              folds={folds}
            />
          )
        }
        fields={
          <>
            <Field label="How much did you count?" required error={fieldError(m.error, 'amount_verified')}>
              <Input inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value.replace(/[^\d.]/g, ''))} autoFocus className="h-11 text-lg tabular-nums" />
            </Field>
            <NoteCounter cheques={close.total_cheque_collected} onUse={setCounted} />
            {diff !== 0 && !undecided && (
              <>
                <p className={cn('rounded-lg p-3 text-sm', diff < 0 ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900')}>
                  <strong>
                    {money(Math.abs(diff))} {diff < 0 ? 'short' : 'extra'}.
                  </strong>{' '}
                  Count again. If it is still different, say why.
                </p>
                <Field label="Why is it different?" required error={fieldError(m.error, 'discrepancy_remarks')}>
                  <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} />
                </Field>
              </>
            )}

            {later ? (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                {later.waiting ? (
                  <>
                    {close.technician?.name ?? 'The technician'}’s handover for <strong>{date(later.date)}</strong> is also waiting and includes this day’s cash. Save this count now, then take the cash in when you check {date(later.date)}.
                  </>
                ) : (
                  <>
                    This day’s cash was carried into {close.technician?.name ?? 'the technician'}’s handover for <strong>{date(later.date)}</strong>, which is already checked. Only the count is saved here.
                  </>
                )}
              </p>
            ) : owed ? (
              <SettleChoice owed={owed} name={name} value={settle} onChange={setSettle} />
            ) : (
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">Where is the cash now?</legend>
              <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
                {(
                  [
                    ['office', 'In the office', 'Goes into the office cash', <Building2 key="o" className="h-4 w-4" />],
                    ['bank', 'Paid into the bank', 'Needs the slip number', <Landmark key="b" className="h-4 w-4" />],
                    ['keep', 'Leave with them', 'Carried to their next handover', <UserRound key="k" className="h-4 w-4" />],
                  ] as const
                ).map(([value, label, hint, icon]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={dest === value}
                    onClick={() => setDest(value)}
                    className={cn(
                      'rounded-xl border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                      dest === value ? 'border-brand-600 bg-brand-50 text-brand-900' : 'border-slate-200 hover:border-slate-300',
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      {icon} {label}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            )}
            {!!owed && settle === 'bank' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Paid by" required>
                  <Select value={bankMethod} onChange={(e) => setBankMethod(e.target.value as typeof bankMethod)}>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank transfer</option>
                    <option value="cheque">Cheque</option>
                  </Select>
                </Field>
                <Field label="Reference" required>
                  <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
                </Field>
              </div>
            )}
            {!owed && dest === 'bank' && (
              <Field label="Bank deposit slip / reference" required error={fieldError(m.error, 'reference_no')}>
                <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
              </Field>
            )}
            {fieldError(m.error, 'cash_close') && <p className="text-sm text-red-700">{fieldError(m.error, 'cash_close')}</p>}
          </>
        }
      />
    </Modal>
    </>
  );
}

/** What the office does about what it owes: pay it now (cash or bank), or leave it for their next handover. */
function SettleChoice({ owed, name, value, onChange }: { owed: number; name: string; value: Settle; onChange: (v: Settle) => void }) {
  const options = [
    ['cash', 'Pay in cash', 'From the office cash', <HandCoins key="c" className="h-4 w-4" />],
    ['bank', 'Pay by UPI or bank', 'Needs the reference', <Landmark key="b" className="h-4 w-4" />],
    ['carry', 'Carry forward', 'Off their next handover', <UserRound key="k" className="h-4 w-4" />],
  ] as const;
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-slate-700">
        Settle the {money(owed)} owed to {name}
      </legend>
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
        {options.map(([v, label, hint, icon]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={cn(
              'rounded-xl border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              value === v ? 'border-brand-600 bg-brand-50 text-brand-900' : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <span className="flex items-center gap-1.5 text-sm font-medium">
              {icon} {label}
            </span>
            <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
