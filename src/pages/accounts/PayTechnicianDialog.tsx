import { useState } from 'react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import { money, toMajor, toMinor, today } from '@/lib/format';
import type { CashAdvanceRow } from '@/lib/types';
import { ConfirmDialog, Field, Input, Modal, Select, Textarea, Button } from '@/components/ui';

/** Paying a technician changes their balance, the office drawer (or the bank) and the books. */
export const PAY_KEYS = [['cash-summary'], ['cash-overview'], ['cash-closes'], ['cash-close'], ['books'], ['expenses'], ['office-day-close']];

export const PAY_METHODS: [CashAdvanceRow['method'], string][] = [
  ['cash', 'Cash from the office'],
  ['upi', 'UPI'],
  ['bank_transfer', 'Bank transfer'],
  ['cheque', 'Cheque'],
];

interface Named {
  id: number;
  name: string;
}

/**
 * Money the office pays a technician: up front for job expenses, or to settle what it owes them. It is not an
 * expense (their bills are): it goes on their balance, and what they hold is taken back at their cash close.
 * `owed` fills in what the office owes them, to settle it; with `closeId`, the checked handover that says so, which
 * the payment then joins.
 */
export function PayTechnicianDialog({ technician, day, owed, closeId, onClose }: { technician?: Named; day?: string; owed?: number; closeId?: number; onClose: () => void }) {
  const { data: techs } = useStaffOptions('technician');
  const [form, setForm] = useState({
    technician_id: technician ? String(technician.id) : '',
    amount: owed ? toMajor(owed) : '',
    given_on: day && day < today() ? day : today(),
    method: 'cash',
    reference_no: '',
    note: owed ? 'Settled what the office owed' : '',
  });
  const set = (k: keyof typeof form, v: string) => setForm((s) => ({ ...s, [k]: v }));
  const m = useApiMutation(
    () =>
      api.post('/accounts/advances', {
        technician_id: Number(form.technician_id) || null,
        amount: toMinor(form.amount),
        given_on: form.given_on,
        method: form.method,
        reference_no: form.method === 'cash' ? null : form.reference_no.trim() || null,
        note: form.note.trim() || null,
        cash_close_id: closeId ?? null,
      }),
    { invalidate: PAY_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n) ?? (n === 'amount' ? fieldError(m.error, 'cash_close_id') : undefined);
  const name = technician?.name ?? techs?.find((t) => String(t.id) === form.technician_id)?.name;

  return (
    <Modal
      open
      onClose={onClose}
      title={name ? `Pay ${name}` : 'Pay technician'}
      description={owed ? `The office owes ${name} ${money(owed)}.` : 'For job expenses, or to settle what the office owes. Their expenses come off it, and what is left is handed back.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!form.technician_id || !form.amount} onClick={() => m.mutate(undefined)}>
            {form.amount ? `Pay ${money(toMinor(form.amount))}` : 'Pay'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {!technician && (
          <Field label="Technician" required className="sm:col-span-2" error={e('technician_id')}>
            <Select value={form.technician_id} onChange={(ev) => set('technician_id', ev.target.value)} autoFocus>
              <option value="">Select…</option>
              {techs?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Amount" required error={e('amount')}>
          <Input inputMode="decimal" value={form.amount} autoFocus={!!technician} onChange={(ev) => set('amount', ev.target.value.replace(/[^\d.]/g, ''))} />
        </Field>
        <Field label="Date" required error={e('given_on')}>
          <Input type="date" value={form.given_on} max={today()} onChange={(ev) => set('given_on', ev.target.value)} />
        </Field>
        <Field label="Paid by" required error={e('method')} className={form.method === 'cash' ? 'sm:col-span-2' : undefined}>
          <Select value={form.method} onChange={(ev) => set('method', ev.target.value)}>
            {PAY_METHODS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        {form.method !== 'cash' && (
          <Field label="Reference" error={e('reference_no')}>
            <Input value={form.reference_no} maxLength={100} onChange={(ev) => set('reference_no', ev.target.value)} />
          </Field>
        )}
        <Field label="Note" className="sm:col-span-2" error={e('note')}>
          <Textarea rows={2} value={form.note} maxLength={300} placeholder="For example, gas and parts for the Kochi jobs" onChange={(ev) => set('note', ev.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** Remove a payment entered by mistake. Refused once a cash close has taken it in. */
export function RemovePaymentDialog({ payment, name, onClose }: { payment: CashAdvanceRow; name: string; onClose: () => void }) {
  const m = useApiMutation(() => api.delete(`/accounts/advances/${payment.id}`), { invalidate: PAY_KEYS, onSuccess: onClose });
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={() => m.mutate(undefined)}
      loading={m.isPending}
      title="Remove payment"
      confirmLabel="Remove payment"
      message={`Remove the ${money(payment.amount)} paid to ${name}? Use this only if it was entered by mistake.`}
    />
  );
}

/** An expense the office entered for a technician that was really money handed to them: move it onto their balance. */
export function ExpenseToPaymentDialog({ expense, name, later, onClose }: { expense: { id: number; amount: number }; name: string; later?: boolean; onClose: () => void }) {
  const m = useApiMutation(() => api.post(`/accounts/advances/from-expense/${expense.id}`), { invalidate: PAY_KEYS, onSuccess: onClose });
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={() => m.mutate(undefined)}
      loading={m.isPending}
      tone="primary"
      title={`Count as paid to ${name}`}
      confirmLabel="Count as paid"
      message={`The ${money(expense.amount)} stops being an expense and goes on ${name}’s balance. Their own expenses come off it, and what is left is handed back.${later ? ' It is counted from their next handover.' : ''}`}
    />
  );
}
