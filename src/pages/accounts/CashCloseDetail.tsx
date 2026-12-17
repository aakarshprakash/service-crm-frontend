import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, HandCoins, Landmark } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, dateTime, money, toMajor, toMinor, today } from '@/lib/format';
import type { CashClose, CashSummary, WalletDay } from '@/lib/types';
import { Button, Card, DataTable, Field, Input, Modal, PageHeader, QueryState, Select, Textarea } from '@/components/ui';
import { MethodLabel, StatusBadge } from '@/components/domain';
import { Hint } from '@/components/tutorial';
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
  const techMismatch = c && c.amount_confirmed !== due;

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

          {techMismatch && (
            <div className="mb-6 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <div>
                Technician declared <strong>{money(c.amount_confirmed)}</strong> against an expected <strong>{money(due)}</strong> (difference {money(c.amount_confirmed - due)}).
                {c.technician_remarks && <p className="mt-1">Remark: “{c.technician_remarks}”</p>}
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6">
              <Card title="Reconciliation">
                <dl className="space-y-2 text-sm">
                  <Line k="Opening (carried forward)" v={c.opening_balance} />
                  <Line k="Cash collected" v={c.total_cash_collected} />
                  <Line k="Cheques collected" v={c.total_cheque_collected} />
                  {!!c.total_advances && <Line k="Paid by the office" v={c.total_advances} />}
                  {!!c.total_expenses && <Line k="Expenses" v={-c.total_expenses} />}
                  <Line k="Expected in hand" v={c.expected_in_hand} strong />
                  <Line k="Declared by technician" v={c.amount_confirmed} />
                  <Line k="Verified count" v={c.amount_verified} />
                  <Line k="Discrepancy" v={c.discrepancy_amount} red={c.discrepancy_amount !== 0} />
                  <Line k="Deposited" v={c.total_deposited} />
                  {c.closing_balance < 0 ? <Line k="Office owes them" v={-c.closing_balance} strong /> : <Line k="Carry forward" v={c.closing_balance} strong />}
                  <div className="border-t border-slate-100 pt-2 text-xs text-slate-500">UPI / bank received (no hand-over): {money(c.total_digital_collected)}</div>
                </dl>
                {c.discrepancy_remarks && <p className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">Accountant: {c.discrepancy_remarks}</p>}
                {c.verifier && <p className="mt-2 text-xs text-slate-500">Verified by {c.verifier.name} · {dateTime(c.verified_at)}</p>}
              </Card>
              <WalletDayCard wallet={q.data?.wallet} />
            </div>

            <div className="space-y-6 lg:col-span-2">
              <Card title={`Collections (${q.data!.payments.length})`} padded={false}>
                <DataTable
                  rows={q.data!.payments}
                  empty={<p className="px-5 py-6 text-sm text-slate-500">No collections in this close (carry-forward only).</p>}
                  columns={[
                    { key: 'time', header: 'Time', render: (p) => dateTime(p.paid_at) },
                    {
                      key: 'receipt',
                      header: 'Receipt',
                      render: (p) => (
                        <>
                          <NewTab to={p.invoice_id ? `/invoices/${p.invoice_id}` : null} title={p.invoice_number ? `Open invoice ${p.invoice_number}` : undefined}>
                            {p.receipt_number}
                          </NewTab>
                          {p.invoice_number && <span className="block text-xs text-slate-500">{p.invoice_number}</span>}
                        </>
                      ),
                    },
                    {
                      key: 'cust',
                      header: 'Customer / call',
                      hideOnMobile: true,
                      render: (p) => (
                        <>
                          <NewTab to={p.customer_id ? `/customers/${p.customer_id}` : null}>{p.customer}</NewTab>
                          {p.customer && p.call_id && ' · '}
                          <NewTab to={p.job_id ? `/jobs/${p.job_id}` : null}>{p.call_id}</NewTab>
                        </>
                      ),
                    },
                    { key: 'method', header: 'Method', render: (p) => <MethodLabel method={p.method} /> },
                    { key: 'ref', header: 'Ref.', hideOnMobile: true, render: (p) => p.reference_no ?? '—' },
                    { key: 'amt', header: 'Amount', render: (p) => money(p.amount), className: 'text-right tabular-nums', headerClassName: 'text-right' },
                  ]}
                />
              </Card>
              <Card title="Deposits" padded={false}>
                <DataTable
                  rows={c.deposits}
                  empty={<p className="px-5 py-6 text-sm text-slate-500">No deposits recorded yet.</p>}
                  columns={[
                    { key: 'date', header: 'Date', render: (d) => date(d.deposit_date) },
                    { key: 'to', header: 'To', render: (d) => (d.deposited_to === 'bank' ? 'Bank' : 'Office') },
                    { key: 'ref', header: 'Reference', render: (d) => d.reference_no ?? '—' },
                    { key: 'by', header: 'Recorded by', hideOnMobile: true, render: (d) => d.recorder?.name },
                    { key: 'amt', header: 'Amount', render: (d) => money(d.amount), className: 'text-right tabular-nums', headerClassName: 'text-right' },
                  ]}
                />
              </Card>
            </div>
          </div>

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

/** A link that opens in a new tab, so the handover being checked stays open; plain text when there is nowhere to go. */
function NewTab({ to, title, children }: { to: string | null; title?: string; children: React.ReactNode }) {
  if (!children) return null;
  if (!to) return <>{children}</>;
  return (
    <Link to={to} target="_blank" rel="noopener noreferrer" title={title} className="text-brand-700 hover:underline">
      {children}
    </Link>
  );
}

function Line({ k, v, strong, red }: { k: string; v: number | null; strong?: boolean; red?: boolean }) {
  return (
    <div className="flex justify-between">
      <dt className="text-slate-500">{k}</dt>
      <dd className={`tabular-nums ${strong ? 'font-semibold text-slate-900' : ''} ${red ? 'font-semibold text-red-700' : ''}`}>{v === null ? '—' : money(v)}</dd>
    </div>
  );
}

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
