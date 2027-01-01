import { useState } from 'react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { toMinor, today } from '@/lib/format';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';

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
