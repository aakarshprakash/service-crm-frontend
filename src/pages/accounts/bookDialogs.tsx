import { useState } from 'react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money, toMajor, toMinor, today } from '@/lib/format';
import { Button, ConfirmDialog, Field, Input, Modal, QueryState, Select, Textarea } from '@/components/ui';
import { useBookYears, type BookOpening } from '@/components/period';

/** Cash paid into the bank, or drawn from it: moves money between the cash and bank accounts, not income or expense. */
export function TransferDialog({ onClose, defaultDate }: { onClose: () => void; defaultDate?: string }) {
  const [form, setForm] = useState({ transfer_date: defaultDate ?? today(), direction: 'cash_to_bank', amount: '', reference_no: '', notes: '' });
  const m = useApiMutation(
    () => api.post('/books/transfers', { ...form, amount: toMinor(form.amount), reference_no: form.reference_no || null, notes: form.notes || null }),
    { invalidate: [['books']], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title="Cash to bank, or bank to cash"
      description="Paying office cash into the bank, or drawing cash from it. It is not income or an expense: the money only moves."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What happened" className="sm:col-span-2">
          <Select value={form.direction} onChange={(ev) => setForm({ ...form, direction: ev.target.value })}>
            <option value="cash_to_bank">Cash paid into the bank</option>
            <option value="bank_to_cash">Cash drawn from the bank</option>
          </Select>
        </Field>
        <Field label="Date" required error={e('transfer_date')}>
          <Input type="date" max={today()} value={form.transfer_date} onChange={(ev) => setForm({ ...form, transfer_date: ev.target.value })} />
        </Field>
        <Field label="Amount" required error={e('amount')}>
          <Input inputMode="decimal" value={form.amount} onChange={(ev) => setForm({ ...form, amount: ev.target.value.replace(/[^\d.]/g, '') })} autoFocus />
        </Field>
        <Field label="Deposit slip / reference" error={e('reference_no')} className="sm:col-span-2">
          <Input value={form.reference_no} maxLength={100} onChange={(ev) => setForm({ ...form, reference_no: ev.target.value })} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea rows={2} maxLength={500} value={form.notes} onChange={(ev) => setForm({ ...form, notes: ev.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** When the financial year starts, and what the business had in cash and bank when its books started. */
export function OpeningDialog({ onClose }: { onClose: () => void }) {
  const q = useBookYears();
  return (
    <Modal open onClose={onClose} title="Financial year & opening balances" description="Choose when your year starts. Past years always stay: pick them from the period list on the Ledger and Profit & loss pages.">
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        {q.data && (
          <div className="space-y-5">
            <YearStart month={q.data.start_month} />
            <Openings openings={q.data.openings} yearStart={q.data.years[0]?.from ?? today()} onClose={onClose} />
          </div>
        )}
      </QueryState>
    </Modal>
  );
}

function YearStart({ month }: { month: number }) {
  const m = useApiMutation((start_month: number) => api.put('/books/years', { start_month }), { invalidate: [['books']] });
  return (
    <Field label="Financial year" hint="Each new year, income and expenses start from zero. Cash, bank and what customers owe carry forward on their own.">
      <Select value={m.isPending ? m.variables : month} disabled={m.isPending} onChange={(ev) => m.mutate(Number(ev.target.value))}>
        {MONTHS.map((name, i) => (
          <option key={name} value={i + 1}>
            {name} to {MONTHS[(i + 11) % 12]}
          </option>
        ))}
      </Select>
    </Field>
  );
}

function Openings({ openings, yearStart, onClose }: { openings: BookOpening[]; yearStart: string; onClose: () => void }) {
  const current = openings[openings.length - 1];
  const earlier = openings.slice(0, -1);
  const [startNew, setStartNew] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const undo = useApiMutation(() => api.delete('/books/opening'), { invalidate: [['books']], onSuccess: onClose });
  return (
    <section className="space-y-4 border-t border-slate-100 pt-4">
      <h3 className="text-sm font-semibold text-slate-900">Opening balances</h3>
      {earlier.length > 0 && (
        <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
          <p className="font-medium text-slate-700">Earlier books, still kept</p>
          <ul className="mt-1 space-y-0.5">
            {earlier.map((o) => (
              <li key={o.date}>
                From {date(o.date)}: cash {money(o.cash)}, bank {money(o.bank)}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setUndoing(true)} className="mt-2 font-medium text-brand-700 hover:underline">
            Undo the new books from {date(current!.date)}
          </button>
        </div>
      )}
      {current && (
        <Field label="What do you want to do?">
          <Select value={startNew ? 'new' : 'correct'} onChange={(ev) => setStartNew(ev.target.value === 'new')}>
            <option value="correct">Correct the balances from {date(current.date)}</option>
            <option value="new">Start new books from a later date</option>
          </Select>
        </Field>
      )}
      {startNew && <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">Cash and bank will start from the figures you type, not from what the earlier books closed at. A new financial year does not need this.</p>}
      <OpeningForm key={startNew ? 'new' : 'correct'} initial={startNew || !current ? { date: yearStart, cash: 0, bank: 0 } : current} startNew={startNew} onClose={onClose} />
      <ConfirmDialog
        open={undoing}
        onClose={() => setUndoing(false)}
        title="Undo the new books?"
        message="Cash and bank will carry on from the earlier books again. No bill, payment or expense is changed."
        confirmLabel="Undo new books"
        loading={undo.isPending}
        onConfirm={() => undo.mutate(undefined)}
      />
    </section>
  );
}

function OpeningForm({ initial, startNew, onClose }: { initial: BookOpening; startNew: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ date: initial.date, cash: toMajor(initial.cash) || '0', bank: toMajor(initial.bank) || '0' });
  const m = useApiMutation(() => api.put('/books/opening', { date: form.date, cash: toMinor(form.cash), bank: toMinor(form.bank), start_new: startNew }), { invalidate: [['books']], toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <div className="space-y-4">
      <Field label="As on date" required error={e('date')} hint="Bills raised before this date and still unpaid are carried in as what customers owed.">
        <Input type="date" value={form.date} onChange={(ev) => setForm({ ...form, date: ev.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Cash in hand" error={e('cash')}>
          <Input inputMode="decimal" value={form.cash} onChange={(ev) => setForm({ ...form, cash: ev.target.value.replace(/[^\d.-]/g, '') })} />
        </Field>
        <Field label="Bank balance" error={e('bank')}>
          <Input inputMode="decimal" value={form.bank} onChange={(ev) => setForm({ ...form, bank: ev.target.value.replace(/[^\d.-]/g, '') })} />
        </Field>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button loading={m.isPending} onClick={() => m.mutate(undefined)}>
          {startNew ? 'Start new books' : 'Save'}
        </Button>
      </div>
    </div>
  );
}
