import { useState } from 'react';
import { Link } from 'react-router';
import { HandCoins } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useListQuery, useStaffOptions } from '@/lib/hooks';
import { date, dateTime, money, toMajor, toMinor, today } from '@/lib/format';
import { useAuth } from '@/auth/AuthProvider';
import type { SalaryAdvance } from '@/lib/types';
import { Badge, Button, Card, Combobox, ConfirmDialog, EmptyState, Field, FilterBar, Input, Modal, PageHeader, Pagination, SearchInput, Select, StatCard, Tabs, Textarea } from '@/components/ui';
import { decimal } from './employeeParts';
import { monthName, thisMonth } from './hrParts';

export const ADVANCE_TONE: Record<SalaryAdvance['status'], 'amber' | 'blue' | 'green' | 'red' | 'slate' | 'violet'> = { requested: 'amber', approved: 'violet', paid: 'blue', closed: 'green', rejected: 'red', cancelled: 'slate' };
const STATUS_LABEL: Record<SalaryAdvance['status'], string> = { requested: 'Waiting', approved: 'To pay', paid: 'Being taken back', closed: 'Settled', rejected: 'Rejected', cancelled: 'Cancelled' };
const REFRESH = [['salary-advances'], ['hr', 'employee'], ['hr-employees'], ['payroll'], ['expenses'], ['books']];

/** Salary given before payday: requests to decide, money to pay out, and what is still to be taken back. */
export default function SalaryAdvancesPage() {
  const list = useListQuery<SalaryAdvance>('salary-advances', '/hr/salary-advances', { status: 'requested' }, (f) => ({ ...f, status: f.status === 'all' ? undefined : f.status }));
  const [adding, setAdding] = useState(false);
  const f = list.filters;
  const meta = list.data?.meta;
  const counts = (meta?.counts ?? {}) as Record<SalaryAdvance['status'], number>;
  return (
    <>
      <PageHeader
        title="Salary advances"
        description="Salary given before payday. It is paid out and booked as an expense the day it is approved, and comes off the next salaries by itself."
        actions={
          <Button icon={<HandCoins className="h-4 w-4" />} onClick={() => setAdding(true)}>
            New advance
          </Button>
        }
      />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Requests waiting" value={counts.requested ?? '–'} tone={counts.requested ? 'amber' : 'green'} onClick={() => list.setFilter('status', 'requested')} />
        <StatCard label="Approved, to pay out" value={money((meta?.to_pay as number) ?? 0)} tone={meta?.to_pay ? 'violet' : 'slate'} onClick={() => list.setFilter('status', 'approved')} />
        <StatCard label="Still to be taken back" value={money((meta?.outstanding as number) ?? 0)} tone="blue" onClick={() => list.setFilter('status', 'paid')} />
      </div>
      <Card padded={false}>
        <Tabs
          className="px-3"
          value={f.status ?? 'requested'}
          onChange={(v) => list.setFilter('status', v)}
          tabs={[...(['requested', 'approved', 'paid', 'closed', 'rejected'] as const).map((s) => ({ value: s as string, label: STATUS_LABEL[s], count: counts[s] })), { value: 'all', label: 'All' }]}
        />
        <FilterBar>
          <SearchInput value={f.search ?? ''} onChange={(v) => list.setFilter('search', v)} placeholder="Employee" className="sm:w-64" />
        </FilterBar>
        {list.data && !list.data.data.length ? (
          <EmptyState title={f.status === 'requested' || !f.status ? 'No requests waiting' : 'Nothing here'} message="Staff can ask for an advance in the app or under My HR." />
        ) : (
          <ul className="divide-y divide-slate-100">{list.data?.data.map((a) => <AdvanceRow key={a.id} a={a} showName />)}</ul>
        )}
        <Pagination meta={meta} onPage={(p) => list.setFilter('page', String(p))} />
      </Card>
      {adding && <NewAdvance onClose={() => setAdding(false)} />}
    </>
  );
}

/** One advance with what can be done to it next. */
export function AdvanceRow({ a, showName }: { a: SalaryAdvance; showName?: boolean }) {
  const { user } = useAuth();
  const [dialog, setDialog] = useState<'approve' | 'reject' | 'pay' | 'repay' | 'plan' | 'undo' | null>(null);
  const [open, setOpen] = useState(false);
  const close = () => setDialog(null);
  const undo = useApiMutation(() => api.delete(`/hr/salary-advances/${a.id}/pay`), { invalidate: REFRESH, onSuccess: close });
  const own = a.user_id === user?.id && user?.role !== 'admin';
  const share = a.amount ? Math.round((a.recovered / a.amount) * 100) : 0;
  const name = a.user?.name ?? 'This employee';
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-slate-900">
            {showName && (
              <Link to={`/hr/employees/${a.user_id}?tab=advances`} className="hover:underline">
                {name}
              </Link>
            )}{' '}
            <Badge tone={ADVANCE_TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
          </p>
          <p className="mt-0.5 text-sm text-slate-600">{a.reason || 'No reason given'}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {dateTime(a.created_at)}
            {a.paid_on && ` · paid ${date(a.paid_on)}`}
            {a.decider && ` · ${a.status === 'rejected' ? 'rejected' : 'approved'} by ${a.decider.name}`}
            {a.decision_note && ` · “${a.decision_note}”`}
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold tabular-nums">{money(a.amount || a.requested_amount)}</p>
          {a.amount > 0 && a.amount !== a.requested_amount && <p className="text-xs text-slate-500">asked for {money(a.requested_amount)}</p>}
          {a.status === 'requested' && <p className="text-xs text-slate-500">back over {a.months} {a.months === 1 ? 'month' : 'months'}</p>}
        </div>
      </div>
      {(a.status === 'paid' || a.status === 'closed') && (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${share}%` }} />
          </div>
          <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-slate-600">
            <span>
              {money(a.recovered)} taken back{a.status === 'paid' && `, ${money(a.outstanding)} left`}
            </span>
            {a.status === 'paid' && (
              <span>
                {money(a.monthly_amount)} a month from {a.recover_from && monthName(a.recover_from)}
              </span>
            )}
          </div>
          {!!a.recoveries?.length && (
            <button type="button" className="mt-1 text-xs text-brand-700 hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Hide' : 'Show'} repayments ({a.recoveries.length})
            </button>
          )}
          {open && (
            <ul className="mt-1 space-y-1 text-xs text-slate-600">
              {a.recoveries?.map((r) => (
                <li key={r.id} className="flex justify-between">
                  <span>{r.month ? <Link to={`/hr/payroll/${r.payroll_run_id}`} className="hover:underline">{monthName(r.month)} salary{r.draft && ' (draft)'}</Link> : `Paid back ${date(r.recovered_on)}`}</span>
                  <span className="tabular-nums">{money(r.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {own && ['requested', 'approved'].includes(a.status) ? (
        <p className="mt-2 text-xs text-slate-500">This is your own: someone else decides it.</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
          {a.status === 'requested' && <Button size="sm" onClick={() => setDialog('approve')}>Approve</Button>}
          {a.status === 'approved' && <Button size="sm" onClick={() => setDialog('pay')}>Record payment</Button>}
          {(a.status === 'requested' || a.status === 'approved') && <Button size="sm" variant="secondary" onClick={() => setDialog('reject')}>{a.status === 'approved' ? 'Cancel advance' : 'Reject'}</Button>}
          {a.status === 'paid' && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setDialog('repay')}>They paid back</Button>
              <Button size="sm" variant="secondary" onClick={() => setDialog('plan')}>Change plan</Button>
              {!a.recovered && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setDialog('undo')}>Undo payment</Button>}
            </>
          )}
        </div>
      )}
      {dialog === 'approve' && <PlanDialog title={`Approve ${name}’s advance`} salary={a.monthly_salary} initial={{ amount: a.requested_amount, months: a.months }} submitLabel="Approve and pay" note pay run={(body) => api.patch(`/hr/salary-advances/${a.id}`, { status: 'approved', ...body })} onClose={close} />}
      {dialog === 'reject' && <RejectDialog id={a.id} onClose={close} />}
      {dialog === 'pay' && <MoneyDialog title={`Pay ${money(a.amount)} to ${name}`} hint="It is added to expenses as a salary advance." submitLabel="Payment made" run={(body) => api.post(`/hr/salary-advances/${a.id}/pay`, body)} onClose={close} />}
      {dialog === 'repay' && <MoneyDialog title={`${name} paid back`} hint={`${money(a.outstanding)} is left. The amount is added to income.`} max={a.outstanding} submitLabel="Save" run={(body) => api.post(`/hr/salary-advances/${a.id}/repay`, body)} onClose={close} />}
      {dialog === 'plan' && <ReplanDialog a={a} onClose={close} />}
      <ConfirmDialog open={dialog === 'undo'} onClose={close} title="Undo this payment?" message="The expense is removed from the books and the advance waits to be paid again." confirmLabel="Undo payment" loading={undo.isPending} onConfirm={() => undo.mutate(undefined)} />
    </li>
  );
}

export function NewAdvance({ employee, onClose }: { employee?: { id: number; name: string; monthly_salary?: number }; onClose: () => void }) {
  const staff = useStaffOptions();
  const [userId, setUserId] = useState(employee ? String(employee.id) : '');
  return (
    <PlanDialog
      title={employee ? `Advance for ${employee.name}` : 'New salary advance'}
      salary={employee?.monthly_salary}
      initial={{ amount: 0, months: 1 }}
      submitLabel="Add and pay"
      reason
      pay
      ready={!!userId}
      run={(body) => api.post('/hr/salary-advances', { ...body, user_id: Number(userId) })}
      onClose={onClose}
      before={(error) =>
        !employee && (
          <Field label="Employee" required error={error('user_id')} className="sm:col-span-2">
            <Combobox value={userId} onChange={setUserId} placeholder="Choose" options={(staff.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))} />
          </Field>
        )
      }
    />
  );
}

interface Plan { amount: number; months: number; recover_from: string; note?: string | null; reason?: string | null; payment_method?: string; reference_no?: string | null }

function PlanDialog({ title, salary, initial, submitLabel, note, reason, pay, ready = true, run, before, onClose }: {
  title: string;
  salary?: number;
  initial: { amount: number; months: number };
  submitLabel: string;
  note?: boolean;
  reason?: boolean;
  /** The advance is paid out today: ask how. */
  pay?: boolean;
  ready?: boolean;
  run: (body: Plan) => Promise<unknown>;
  before?: (error: (n: string) => string | undefined) => React.ReactNode;
  onClose: () => void;
}) {
  const [form, setForm] = useState({ amount: initial.amount ? toMajor(initial.amount) : '', months: String(initial.months), recover_from: thisMonth(), text: '', payment_method: 'cash', reference_no: '' });
  const amount = toMinor(form.amount);
  const months = Math.max(1, Number(form.months) || 1);
  const monthly = Math.min(amount, Math.ceil(amount / months / 100) * 100);
  const m = useApiMutation(() => run({ amount, months, recover_from: form.recover_from, ...(note ? { note: form.text || null } : {}), ...(reason ? { reason: form.text || null } : {}), ...(pay ? { payment_method: form.payment_method, reference_no: form.reference_no || null } : {}) }), { invalidate: REFRESH, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={[salary ? `Monthly salary ${money(salary)}.` : '', pay ? 'It is paid out today and shows in today’s expenses.' : ''].filter(Boolean).join(' ') || undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!ready || !amount || !form.recover_from} onClick={() => m.mutate(undefined)}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {before?.(e)}
        <Field label="Amount" required error={e('amount')}>
          <Input inputMode="decimal" value={form.amount} onChange={(ev) => setForm({ ...form, amount: decimal(ev.target.value) })} />
        </Field>
        <Field label="Take it back over" required error={e('months')}>
          <Select value={form.months} onChange={(ev) => setForm({ ...form, months: ev.target.value })}>
            {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n === 1 ? '1 salary' : `${n} salaries`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Starting with the salary for" required error={e('recover_from')}>
          <Input type="month" min={thisMonth(-1)} value={form.recover_from} onChange={(ev) => setForm({ ...form, recover_from: ev.target.value })} />
        </Field>
        {amount > 0 && (
          <div className="self-end rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            <strong className="tabular-nums">{money(monthly)}</strong> comes off each salary.
            {!!salary && monthly > salary / 2 && <span className="block text-xs text-amber-800">That is more than half of their salary.</span>}
          </div>
        )}
        {pay && (
          <>
            <Field label="Paid by" error={e('payment_method')}>
              <Select value={form.payment_method} onChange={(ev) => setForm({ ...form, payment_method: ev.target.value })}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="cheque">Cheque</option>
              </Select>
            </Field>
            <Field label="Reference number" hint="Optional" error={e('reference_no')}>
              <Input value={form.reference_no} maxLength={100} onChange={(ev) => setForm({ ...form, reference_no: ev.target.value })} />
            </Field>
          </>
        )}
        {(note || reason) && (
          <Field label={note ? 'Note to the employee' : 'What it is for'} className="sm:col-span-2" error={e('note') ?? e('reason')}>
            <Textarea rows={2} maxLength={300} value={form.text} onChange={(ev) => setForm({ ...form, text: ev.target.value })} />
          </Field>
        )}
        {e('status') && <p className="text-sm text-red-600 sm:col-span-2">{e('status')}</p>}
      </div>
    </Modal>
  );
}

function ReplanDialog({ a, onClose }: { a: SalaryAdvance; onClose: () => void }) {
  const [form, setForm] = useState({ monthly: toMajor(a.monthly_amount), from: a.recover_from && a.recover_from > thisMonth(-1) ? a.recover_from : thisMonth() });
  const monthly = toMinor(form.monthly);
  const m = useApiMutation(() => api.put(`/hr/salary-advances/${a.id}/plan`, { monthly_amount: monthly, recover_from: form.from }), { invalidate: REFRESH, toastValidation: false, onSuccess: onClose });
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title="Change the repayment plan"
      description={`${money(a.outstanding)} is left to take back.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!monthly} onClick={() => m.mutate(undefined)}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Comes off each salary" required error={fieldError(m.error, 'monthly_amount')} hint={monthly ? `Settled in ${Math.ceil(a.outstanding / monthly)} salaries.` : undefined}>
          <Input inputMode="decimal" value={form.monthly} onChange={(ev) => setForm({ ...form, monthly: decimal(ev.target.value) })} />
        </Field>
        <Field label="Starting with the salary for" required error={fieldError(m.error, 'recover_from')} hint="Choose a later month to skip some.">
          <Input type="month" value={form.from} onChange={(ev) => setForm({ ...form, from: ev.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function RejectDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const [note, setNote] = useState('');
  const m = useApiMutation(() => api.patch(`/hr/salary-advances/${id}`, { status: 'rejected', note }), { invalidate: REFRESH, toastValidation: false, onSuccess: onClose });
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title="Don’t give this advance"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button variant="danger" loading={m.isPending} disabled={!note.trim()} onClick={() => m.mutate(undefined)}>
            Reject
          </Button>
        </>
      }
    >
      <Field label="Reason" required error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')} hint="The employee sees it.">
        <Textarea rows={2} maxLength={300} value={note} onChange={(ev) => setNote(ev.target.value)} />
      </Field>
    </Modal>
  );
}

function MoneyDialog({ title, hint, max, submitLabel, run, onClose }: { title: string; hint: string; max?: number; submitLabel: string; run: (body: object) => Promise<unknown>; onClose: () => void }) {
  const [form, setForm] = useState({ amount: max ? toMajor(max) : '', payment_method: max ? 'cash' : 'bank_transfer', paid_on: today(), reference_no: '' });
  const amount = toMinor(form.amount);
  const m = useApiMutation(() => run({ payment_method: form.payment_method, paid_on: form.paid_on, reference_no: form.reference_no || null, ...(max ? { amount } : {}) }), { invalidate: [...REFRESH, ['income']], toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={hint}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={max !== undefined && (!amount || amount > max)} onClick={() => m.mutate(undefined)}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {max !== undefined && (
          <Field label="Amount" required error={amount > max ? `Only ${money(max)} is left.` : e('amount')}>
            <Input inputMode="decimal" value={form.amount} onChange={(ev) => setForm({ ...form, amount: decimal(ev.target.value) })} />
          </Field>
        )}
        <Field label="Paid by" error={e('payment_method')}>
          <Select value={form.payment_method} onChange={(ev) => setForm({ ...form, payment_method: ev.target.value })}>
            <option value="bank_transfer">Bank transfer</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="cheque">Cheque</option>
          </Select>
        </Field>
        <Field label="Date" error={e('paid_on') ?? e('status')}>
          <Input type="date" max={today()} value={form.paid_on} onChange={(ev) => setForm({ ...form, paid_on: ev.target.value })} />
        </Field>
        <Field label="Reference number" error={e('reference_no')}>
          <Input value={form.reference_no} maxLength={100} onChange={(ev) => setForm({ ...form, reference_no: ev.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
