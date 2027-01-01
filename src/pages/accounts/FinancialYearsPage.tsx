import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarRange, CheckCircle2, Lock, LockOpen, Pencil } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money, toMajor, toMinor } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button, Field, Input, Modal, PageHeader, QueryState, Textarea } from '@/components/ui';

interface Money {
  cash: number;
  bank: number;
}
interface Year {
  label: string;
  from: string;
  to: string;
  current: boolean;
  closed: boolean;
  opening: Money;
  opening_date: string;
  closing: Money | null;
  closed_at: string | null;
  closed_by: string | null;
  can_close: boolean;
  can_reopen: boolean;
}
interface Check {
  year: Year;
  blockers: { key: 'claims' | 'cash' | 'prebills'; text: string }[];
  warnings: { key: string; text: string }[];
  closing: Money;
  next: { label: string; from: string; to: string } & Money;
}

/** A closed year changes what every money screen shows and allows. */
const INVALIDATE = [['books'], ['office-close'], ['settings']];

/** Where each thing that must be settled first is settled. */
const SETTLE: Record<Check['blockers'][number]['key'], { to: string; label: string }> = {
  claims: { to: '/accounts/expense-claims', label: 'Approve or reject' },
  cash: { to: '/accounts/cash-close', label: 'Take the cash' },
  prebills: { to: '/invoices', label: 'See invoices' },
};

/** Every financial year: what it opened and closed with, and closing it once it is over. */
export default function FinancialYearsPage() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['books', 'financial-years'], queryFn: () => api.get<Envelope<{ years: Year[]; start_month: number; has_opening: boolean }>>('/books/financial-years').then((r) => r.data) });
  const [dialog, setDialog] = useState<{ kind: 'close' | 'reopen' | 'opening'; year: Year } | null>(null);
  const done = () => setDialog(null);

  return (
    <>
      <PageHeader title="Financial years" description="When a year is over, close it. Nothing in it can be changed after that, and you can still view it any time." />
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        <ul className="space-y-4">
          {q.data?.years.map((y) => (
            <YearCard key={y.from} year={y} canClose={can('books.close')} canReopen={can('books.reopen')} onAction={(kind) => setDialog({ kind, year: y })} />
          ))}
        </ul>
        {can('settings.manage') && (
          <p className="mt-5 text-sm text-slate-500">
            The month your year starts in is set under{' '}
            <Link to="/settings?tab=preferences" className="font-medium text-brand-700 hover:underline">
              Settings → Preferences
            </Link>
            .
          </p>
        )}
      </QueryState>
      {dialog?.kind === 'close' && <CloseYear year={dialog.year} onClose={done} />}
      {dialog?.kind === 'reopen' && <ReopenYear year={dialog.year} onClose={done} />}
      {dialog?.kind === 'opening' && <OpeningBalance year={dialog.year} first={!q.data?.has_opening} onClose={done} />}
    </>
  );
}

function YearCard({ year: y, canClose, canReopen, onAction }: { year: Year; canClose: boolean; canReopen: boolean; onAction: (kind: 'close' | 'reopen' | 'opening') => void }) {
  return (
    <li className="rounded-2xl border border-slate-200 bg-white shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-xl font-bold tracking-tight text-navy-900">{y.label}</h2>
          <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', y.closed ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-800')}>
            {y.closed && <Lock className="h-3 w-3" aria-hidden />}
            {y.closed ? 'Closed' : 'Open'}
          </span>
          <span className="text-sm text-slate-500">
            {date(y.from)} to {date(y.to)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/accounts/ledger?tab=trial&from=${y.from}&to=${y.to}`}>
            <Button variant="secondary" size="sm">
              View
            </Button>
          </Link>
          {y.can_reopen && canReopen && (
            <Button variant="secondary" size="sm" icon={<LockOpen className="h-4 w-4" />} onClick={() => onAction('reopen')}>
              Reopen
            </Button>
          )}
          {y.can_close && canClose && (
            <Button size="sm" icon={<Lock className="h-4 w-4" />} onClick={() => onAction('close')}>
              Close year
            </Button>
          )}
        </div>
      </div>
      <dl className="grid gap-x-8 gap-y-3 px-5 py-4 sm:grid-cols-2">
        <Balance label={y.opening_date > y.from ? `Opening balance (${date(y.opening_date)})` : 'Opening balance'} value={y.opening} onEdit={!y.closed && canClose ? () => onAction('opening') : undefined} />
        {y.closing ? <Balance label="Closing balance" value={y.closing} /> : <div className="self-center text-sm text-slate-500">This year is still running.</div>}
      </dl>
      {y.closed && y.closed_at && (
        <p className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500">
          Closed on {date(y.closed_at)}
          {y.closed_by ? ` by ${y.closed_by}` : ''}
        </p>
      )}
    </li>
  );
}

function Balance({ label, value, onEdit }: { label: string; value: Money; onEdit?: () => void }) {
  return (
    <div>
      <dt className="flex items-center gap-2 text-sm text-slate-500">
        {label}
        {onEdit && (
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
            <Pencil className="h-3 w-3" aria-hidden /> Change
          </button>
        )}
      </dt>
      <dd className="mt-0.5 flex flex-wrap gap-x-6 text-slate-900">
        <span>
          Cash <span className="font-semibold tabular-nums">{money(value.cash)}</span>
        </span>
        <span>
          Bank <span className="font-semibold tabular-nums">{money(value.bank)}</span>
        </span>
      </dd>
    </div>
  );
}

/** Settle what is left, confirm what the new year starts with, done. */
function CloseYear({ year, onClose }: { year: Year; onClose: () => void }) {
  // Always fresh: what was waiting may have been settled a moment ago.
  const q = useQuery({
    queryKey: ['books', 'financial-years', 'check', year.from],
    queryFn: () => api.get<Envelope<Check>>('/books/financial-years/check', { from: year.from }).then((r) => r.data),
    staleTime: 0,
    gcTime: 0,
  });
  return (
    <Modal open onClose={onClose} title={`Close the year ${year.label}`}>
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        {q.data && (q.data.blockers.length ? <SettleFirst check={q.data} checking={q.isFetching} onAgain={() => q.refetch()} onClose={onClose} /> : <ConfirmClose check={q.data} onClose={onClose} />)}
      </QueryState>
    </Modal>
  );
}

function SettleFirst({ check, checking, onAgain, onClose }: { check: Check; checking: boolean; onAgain: () => void; onClose: () => void }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">Settle these first. Then {check.year.label} can be closed.</p>
      <ul className="divide-y divide-slate-100 rounded-xl border border-amber-200 bg-amber-50/50">
        {check.blockers.map((b) => (
          <li key={b.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="flex min-w-0 flex-1 items-start gap-2 text-sm text-slate-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
              {b.text}
            </span>
            <Link to={SETTLE[b.key].to} className="text-sm font-medium text-brand-700 hover:underline">
              {SETTLE[b.key].label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button loading={checking} onClick={onAgain}>
          Check again
        </Button>
      </div>
    </div>
  );
}

const amountOnly = (v: string) => v.replace(/[^\d.-]/g, '');

function ConfirmClose({ check, onClose }: { check: Check; onClose: () => void }) {
  const { year, next, closing } = check;
  const [form, setForm] = useState({ cash: toMajor(next.cash) || '0', bank: toMajor(next.bank) || '0' });
  const m = useApiMutation(() => api.post('/books/financial-years/close', { from: year.from, cash: toMinor(form.cash), bank: toMinor(form.bank) }), { invalidate: INVALIDATE, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  const carried = { cash: toMajor(closing.cash) || '0', bank: toMajor(closing.bank) || '0' };
  const same = form.cash === carried.cash && form.bank === carried.bank;
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
        <span>
          Everything in {year.label} is settled. It closes with cash {money(closing.cash)} and bank {money(closing.bank)}.
          {check.warnings.map((w) => (
            <span key={w.key} className="block">
              {w.text}
            </span>
          ))}
        </span>
      </p>
      <fieldset>
        <legend className="text-sm font-semibold text-slate-900">Opening balance for {next.label}</legend>
        <div className="mt-2 grid grid-cols-2 gap-4">
          <Field label="Cash" error={e('cash')}>
            <Input inputMode="decimal" value={form.cash} onChange={(ev) => setForm({ ...form, cash: amountOnly(ev.target.value) })} />
          </Field>
          <Field label="Bank" error={e('bank')}>
            <Input inputMode="decimal" value={form.bank} onChange={(ev) => setForm({ ...form, bank: amountOnly(ev.target.value) })} />
          </Field>
        </div>
        {!same && (
          <button type="button" onClick={() => setForm(carried)} className="mt-2 text-sm font-medium text-brand-700 hover:underline">
            Use the closing balance of {year.label}
          </button>
        )}
      </fieldset>
      {e('year') && <p className="text-sm text-red-700">{e('year')}</p>}
      <p className="text-sm text-slate-500">After this, {year.label} can only be viewed.</p>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button icon={<Lock className="h-4 w-4" />} loading={m.isPending} onClick={() => m.mutate(undefined)}>
          Close {year.label}
        </Button>
      </div>
    </div>
  );
}

function ReopenYear({ year, onClose }: { year: Year; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const m = useApiMutation(() => api.post('/books/financial-years/reopen', { from: year.from, reason }), { invalidate: INVALIDATE, toastValidation: false, onSuccess: onClose });
  return (
    <Modal
      open
      onClose={onClose}
      title={`Reopen ${year.label}?`}
      description="Its entries can be changed again until you close it once more. Your name and the reason are kept on record."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!reason.trim()} loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Reopen {year.label}
          </Button>
        </>
      }
    >
      <Field label="Why is it being reopened?" required error={fieldError(m.error, 'reason') ?? fieldError(m.error, 'year')}>
        <Textarea rows={3} maxLength={500} value={reason} onChange={(ev) => setReason(ev.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function OpeningBalance({ year, first, onClose }: { year: Year; first: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ cash: toMajor(year.opening.cash) || '0', bank: toMajor(year.opening.bank) || '0', date: year.opening_date });
  const m = useApiMutation(() => api.put('/books/financial-years/opening', { from: year.from, cash: toMinor(form.cash), bank: toMinor(form.bank), ...(first ? { date: form.date } : {}) }), { invalidate: INVALIDATE, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title={first ? 'Opening balance' : `Opening balance for ${year.label}`}
      description={first ? 'What you had in cash and in the bank on the day you start keeping your accounts here.' : `What you had in cash and in the bank on ${date(year.opening_date)}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={<CalendarRange className="h-4 w-4" />} loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        {first && (
          <Field label="As on date" required error={e('date')} className="col-span-2">
            <Input type="date" value={form.date} onChange={(ev) => setForm({ ...form, date: ev.target.value })} />
          </Field>
        )}
        <Field label="Cash" error={e('cash')}>
          <Input inputMode="decimal" value={form.cash} onChange={(ev) => setForm({ ...form, cash: amountOnly(ev.target.value) })} />
        </Field>
        <Field label="Bank" error={e('bank')}>
          <Input inputMode="decimal" value={form.bank} onChange={(ev) => setForm({ ...form, bank: amountOnly(ev.target.value) })} />
        </Field>
      </div>
    </Modal>
  );
}
