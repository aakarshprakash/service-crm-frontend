import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, Circle, HandCoins, Landmark } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, dateTime, money, toMajor, toMinor, today } from '@/lib/format';
import type { CashClose, CashSummary, WalletDay } from '@/lib/types';
import { Button, Card, DataTable, Field, Input, Modal, PageHeader, QueryState, Select, Textarea } from '@/components/ui';
import { StatusBadge } from '@/components/domain';
import { Hint } from '@/components/tutorial';
import { cn } from '@/lib/utils';
import { DecideDialog, RevertClaimDialog, type ClaimToDecide } from '@/pages/expenses/claimDialogs';
import { CashSlip, SettlementDetails, claimTotals, expenseLines, hasSettlementDetails, useFolds, type Decision } from './CashExpenses';
import { TakeCashDialog } from './DailyDesk';
import { PayTechnicianDialog } from './PayTechnicianDialog';
import { RevertButton, RevertHandoverDialog } from './RevertHandover';
import { WalletDayCard } from './Wallet';

/** The close, and whether it is the technician's latest (cash is taken in against the latest one). */
type Close = CashClose & { is_latest?: boolean; latest_close_date?: string | null; latest_waiting?: boolean };

export default function CashCloseDetail() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['cash-close', id], queryFn: () => api.get<Envelope<{ close: Close; payments: CashSummary['payments']; wallet?: WalletDay | null }>>(`/accounts/cash-close/${id}`).then((r) => r.data) });
  const [dialog, setDialog] = useState<'take' | 'deposit' | 'revert' | 'pay' | null>(null);
  const { can } = useAuth();
  const navigate = useNavigate();
  const c = q.data?.close;
  const due = Math.max(0, c?.expected_in_hand ?? 0);
  const name = c?.technician?.name ?? 'the technician';
  // The same figures as the count pop-up, so both always agree.
  const day = c?.close_date.slice(0, 10);
  const summary = useQuery({
    queryKey: ['cash-summary', String(c?.technician_id), day],
    queryFn: () => api.get<Envelope<CashSummary>>('/accounts/cash-summary', { technician_id: c!.technician_id, date: day }).then((r) => r.data),
    enabled: !!c,
  });
  const s = summary.data;
  const claims = s ? claimTotals(s) : null;
  const folds = useFolds(['expenses', 'entered', 'paid', 'received']);
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const [revertingClaim, setRevertingClaim] = useState<ClaimToDecide | null>(null);

  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {c && (
        <>
          <PageHeader
            back={
              <Link to="/accounts/cash-close" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
                <ArrowLeft className="h-4 w-4" /> Cash from technicians
              </Link>
            }
            title={
              <span className="flex items-center gap-3">
                {c.technician?.name} · {date(c.close_date)} <StatusBadge status={c.status} />
              </span>
            }
            description={`Submitted ${dateTime(c.submitted_at)}${c.force_closed ? ' by admin on behalf of the technician' : ''}${c.branch ? ` · ${c.branch.name}` : ''}`}
            actions={
              <>
                {/* One step: count what was handed over and say where the cash is now (the office, by default). */}
                {c.status === 'submitted' && (
                  <Hint text="Count the cash and cheques the technician handed over, then choose where the cash is now: the office cash (usual), the bank, or still with them. A different count needs a reason.">
                    <Button icon={<HandCoins className="h-4 w-4" />} onClick={() => setDialog('take')}>
                      Count &amp; take cash
                    </Button>
                  </Hint>
                )}
                {c.is_latest !== false && can('cash.verify') && (
                  <Hint text="Undo this handover if it was made by mistake: the day goes back to not closed and is closed again.">
                    <RevertButton size="md" onClick={() => setDialog('revert')} />
                  </Hint>
                )}
                {/* Carried forward when it was checked: pay it now and this handover reads settled. */}
                {c.verified_at && c.closing_balance < 0 && c.is_latest !== false && can('expenses.manage') && (
                  <Button icon={<HandCoins className="h-4 w-4" />} onClick={() => setDialog('pay')}>
                    Pay {money(-c.closing_balance)}
                  </Button>
                )}
                {c.status === 'verified' && c.closing_balance > 0 && c.is_latest !== false && (
                  <Hint text="The count is saved but the cash stayed with the technician. Record it here when it reaches the office or the bank.">
                    <Button variant="secondary" icon={<Landmark className="h-4 w-4" />} onClick={() => setDialog('deposit')}>
                      Take the cash now
                    </Button>
                  </Hint>
                )}
              </>
            }
          />

          <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
            <div className="space-y-4">
              <CashSlip
                name={name}
                lines={[
                  { label: 'Carried from before', amount: c.opening_balance },
                  { label: 'Cash collected', amount: c.total_cash_collected },
                  ...(c.total_cheque_collected ? [{ label: 'Cheques collected', amount: c.total_cheque_collected }] : []),
                  ...(c.total_advances ? [{ label: 'Paid by the office', amount: c.total_advances }] : []),
                  ...expenseLines(claims?.approvedTotal ?? c.total_expenses ?? 0, claims?.pendingTotal ?? 0),
                ]}
                expected={c.expected_in_hand}
                undecided={claims?.pending.length ?? 0}
              />
              <ol className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-card">
                <Step
                  done
                  warn={c.amount_confirmed !== due}
                  title={<>{name} counted <strong className="tabular-nums">{money(c.amount_confirmed)}</strong></>}
                  note={c.amount_confirmed === due ? 'Same as the amount to take' : difference(c.amount_confirmed - due)}
                  quote={c.technician_remarks}
                />
                <Step
                  done={!!c.verified_at}
                  warn={!!c.discrepancy_amount}
                  title={c.verified_at ? <>Office counted <strong className="tabular-nums">{money(c.amount_verified ?? 0)}</strong></> : 'Office count'}
                  note={c.verified_at ? `${c.discrepancy_amount ? `${difference(c.discrepancy_amount)} · ` : ''}${c.verifier ? `${c.verifier.name}, ` : ''}${dateTime(c.verified_at)}` : 'Not counted yet. Use Count & take cash.'}
                  quote={c.discrepancy_remarks}
                />
                <Step
                  done={!!c.verified_at && c.closing_balance <= 0}
                  warn={!!c.verified_at && c.closing_balance < 0}
                  title={
                    c.closing_balance < 0 && c.verified_at ? (
                      <>Office owes {name} <strong className="tabular-nums">{money(-c.closing_balance)}</strong></>
                    ) : c.total_deposited > 0 ? (
                      <>Taken in <strong className="tabular-nums">{money(c.total_deposited)}</strong></>
                    ) : (
                      'Cash taken in'
                    )
                  }
                  note={
                    c.closing_balance > 0
                      ? c.is_latest === false && c.latest_close_date
                        ? `${money(c.closing_balance)} went on to the handover of ${date(c.latest_close_date)}`
                        : `${money(c.closing_balance)} is still with ${name}`
                      : c.verified_at
                        ? 'Nothing left to take'
                        : 'After the count'
                  }
                />
              </ol>
              {!!s?.after_close && (
                <p className="rounded-xl bg-sky-50 p-4 text-sm text-sky-900">
                  {name} collected another <strong>{money(s.after_close)}</strong> after handing over. It comes with their next handover.
                </p>
              )}
              <WalletDayCard wallet={q.data?.wallet} />
            </div>

            <div className="space-y-6">
              <Card title="What is in this handover">
                {s && hasSettlementDetails(s) ? (
                  <SettlementDetails summary={s} closeId={c.id} folds={folds} onDecide={setDeciding} onRevert={setRevertingClaim} />
                ) : (
                  <p className="text-sm text-slate-500">{summary.isLoading ? 'Loading…' : 'No collections or expenses: only money carried from before.'}</p>
                )}
              </Card>
              {!!c.deposits?.length && (
                <Card title="Cash taken in" padded={false}>
                  <DataTable
                    rows={c.deposits}
                    columns={[
                      { key: 'date', header: 'Date', render: (d) => date(d.deposit_date) },
                      { key: 'to', header: 'To', render: (d) => (d.deposited_to === 'bank' ? 'Bank' : 'Office cash') },
                      { key: 'ref', header: 'Reference', render: (d) => d.reference_no ?? '—' },
                      { key: 'by', header: 'Recorded by', hideOnMobile: true, render: (d) => d.recorder?.name },
                      { key: 'amt', header: 'Amount', render: (d) => money(d.amount), className: 'text-right tabular-nums', headerClassName: 'text-right' },
                    ]}
                  />
                </Card>
              )}
            </div>
          </div>

          {deciding && <DecideDialog claim={deciding.claim} action={deciding.action} onClose={() => setDeciding(null)} />}
          {revertingClaim && <RevertClaimDialog claim={revertingClaim} onClose={() => setRevertingClaim(null)} />}
          {dialog === 'pay' && c.technician && (
            <PayTechnicianDialog technician={{ id: c.technician_id, name: c.technician.name }} owed={-c.closing_balance} closeId={c.id} onClose={() => setDialog(null)} />
          )}
          {dialog === 'take' && (
            <TakeCashDialog close={c} later={c.is_latest === false && c.latest_close_date ? { date: c.latest_close_date, waiting: !!c.latest_waiting } : null} onClose={() => setDialog(null)} />
          )}
          {dialog === 'deposit' && <DepositDialog close={c} onClose={() => setDialog(null)} />}
          {dialog === 'revert' && <RevertHandoverDialog close={c} onClose={() => setDialog(null)} onDone={() => navigate('/accounts/cash-close', { replace: true })} />}
        </>
      )}
    </QueryState>
  );
}

/** One step of a handover: the technician's count, the office's count, the cash taken in. */
function Step({ done, warn, title, note, quote }: { done: boolean; warn?: boolean; title: React.ReactNode; note: string; quote?: string | null }) {
  const Icon = warn ? AlertTriangle : done ? Check : Circle;
  return (
    <li className="flex gap-3">
      <span className={cn('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full', warn ? 'bg-amber-100 text-amber-800' : done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400')}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className={done || warn ? 'text-slate-900' : 'text-slate-500'}>{title}</p>
        <p className={cn('text-xs', warn ? 'font-medium text-amber-800' : 'text-slate-500')}>{note}</p>
        {quote && <p className="mt-1 text-slate-600">“{quote}”</p>}
      </div>
    </li>
  );
}

const difference = (diff: number) => `${money(Math.abs(diff))} ${diff < 0 ? 'short' : 'extra'}`;

function DepositDialog({ close, onClose }: { close: CashClose; onClose: () => void }) {
  const [form, setForm] = useState({ amount: toMajor(close.closing_balance), deposited_to: 'office', reference_no: '', deposit_date: today(), remarks: '' });
  const m = useApiMutation(() => api.post(`/accounts/cash-close/${close.id}/deposit`, { ...form, amount: toMinor(form.amount), reference_no: form.reference_no || null }), {
    invalidate: [['cash-close', String(close.id)], ['cash-closes'], ['cash-overview'], ['books']],
    toastValidation: false,
    onSuccess: onClose,
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Take the cash"
      description={`Cash still with ${close.technician?.name}: ${money(close.closing_balance)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Save deposit
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount" required error={fieldError(m.error, 'amount')}>
          <Input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d.]/g, '') })} />
        </Field>
        <Field label="Deposited to" required>
          <Select value={form.deposited_to} onChange={(e) => setForm({ ...form, deposited_to: e.target.value })}>
            <option value="office">Office cash</option>
            <option value="bank">Paid into the bank</option>
          </Select>
        </Field>
        <Field label="Reference no." required={form.deposited_to === 'bank'} error={fieldError(m.error, 'reference_no')}>
          <Input value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} />
        </Field>
        <Field label="Date" required error={fieldError(m.error, 'deposit_date')}>
          <Input type="date" max={today()} value={form.deposit_date} onChange={(e) => setForm({ ...form, deposit_date: e.target.value })} />
        </Field>
        <Field label="Remarks" className="sm:col-span-2">
          <Textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
