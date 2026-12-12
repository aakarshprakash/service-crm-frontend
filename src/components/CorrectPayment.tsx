import { useState } from 'react';
import { PencilLine } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import { calendarDay, date, money, toMajor, toMinor, today } from '@/lib/format';
import type { Payment } from '@/lib/types';
import { Badge, Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';

const OFFLINE = ['cash', 'upi', 'cheque', 'bank_transfer'];

/** Whether this receipt can be corrected, and if not, why. */
function correctable(p: Payment): { ok: boolean; why?: string } {
  if (p.status !== 'success' || !OFFLINE.includes(p.method)) return { ok: false, why: 'Online payments can’t be corrected here.' };
  if (p.cash_close_id) return { ok: false, why: 'This receipt is in a technician’s cash close. Revert that close first, then correct it.' };
  return { ok: true };
}

/** Small "Corrected" mark with who, when and why, shown next to a corrected receipt. */
export function CorrectedBadge({ payment }: { payment: Payment }) {
  if (!payment.corrected_at) return null;
  const who = payment.corrector?.name ? ` by ${payment.corrector.name}` : '';
  const text = `Corrected${who} on ${date(payment.corrected_at)}${payment.correction_note ? `: ${payment.correction_note}` : ''}`;
  return (
    <span title={text} aria-label={text}>
      <Badge tone="amber">Corrected</Badge>
    </span>
  );
}

/** Button that opens the correction dialog for one receipt; nothing for people who can't correct receipts. */
export function CorrectPaymentButton({ payment, invalidate }: { payment: Payment; invalidate: unknown[][] }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  if (!can('payments.correct')) return null;
  const state = correctable(payment);
  const label = state.ok ? 'Correct this receipt' : state.why!;
  return (
    <>
      <Button size="sm" variant="ghost" aria-label={label} title={label} disabled={!state.ok} onClick={() => setOpen(true)}>
        <PencilLine className="h-3.5 w-3.5" />
      </Button>
      {open && <CorrectPayment payment={payment} invalidate={invalidate} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * Fix a receipt recorded wrongly (cash taken as UPI, the wrong amount, entered by the office for a technician, the
 * wrong day) instead of deleting it and entering it again. The receipt keeps its number; a reason is required.
 */
function CorrectPayment({ payment, invalidate, onClose }: { payment: Payment; invalidate: unknown[][]; onClose: () => void }) {
  const { data: staff } = useStaffOptions();
  const collectorId = payment.collected_by ?? payment.collector?.id ?? null;
  const initial = {
    method: payment.method as string,
    amount: toMajor(payment.amount),
    collected_by: collectorId ? String(collectorId) : '',
    paid_on: payment.paid_at ? calendarDay(payment.paid_at) : today(),
    reference_no: payment.reference_no ?? '',
    reason: '',
  };
  const [form, setForm] = useState(initial);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  // Someone no longer active can still be the one who collected it.
  const people = [...(staff ?? [])];
  if (collectorId && payment.collector && !people.some((s) => s.id === collectorId)) people.unshift({ ...payment.collector, role: '', branch_id: null, punch_status: '' });

  const changed = (['method', 'amount', 'collected_by', 'paid_on', 'reference_no'] as const).filter((k) => form[k] !== initial[k]);
  const m = useApiMutation(
    () =>
      api.patch(`/payments/${payment.id}`, {
        ...(changed.includes('method') && { method: form.method }),
        ...(changed.includes('amount') && { amount: toMinor(form.amount) }),
        ...(changed.includes('collected_by') && { collected_by: form.collected_by ? Number(form.collected_by) : null }),
        ...(changed.includes('paid_on') && { paid_on: form.paid_on }),
        ...((changed.includes('reference_no') || changed.includes('method')) && { reference_no: form.method === 'cash' ? null : form.reference_no || null }),
        reason: form.reason.trim(),
      }),
    { invalidate, toastValidation: false, onSuccess: onClose },
  );
  const err = (k: string) => fieldError(m.error, k);
  const general = err('payment');

  return (
    <Modal
      open
      onClose={onClose}
      title={`Correct receipt ${payment.receipt_number ?? ''}`}
      description={`Now ${money(payment.amount)} · ${payment.collector?.name ?? 'Office'} · ${date(payment.paid_at)}. The receipt keeps its number; the change and your reason are saved with it.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!changed.length || form.reason.trim().length < 5} onClick={() => m.mutate(undefined)}>
            Save correction
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {general && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{general}</p>}
        <Field label="Method" error={err('method')}>
          <Select value={form.method} onChange={(e) => set('method', e.target.value)}>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="cheque">Cheque</option>
            <option value="bank_transfer">Bank transfer</option>
          </Select>
        </Field>
        <Field label="Amount" error={err('amount')}>
          <Input inputMode="decimal" value={form.amount} onChange={(e) => set('amount', e.target.value.replace(/[^\d.]/g, ''))} />
        </Field>
        <Field label="Collected by" error={err('collected_by')} hint="Who has the money. A technician’s cash goes into their next cash close.">
          <Select value={form.collected_by} onChange={(e) => set('collected_by', e.target.value)}>
            <option value="">Office (counter)</option>
            {people.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date received" error={err('paid_on')}>
          <Input type="date" value={form.paid_on} max={today()} onChange={(e) => set('paid_on', e.target.value)} />
        </Field>
        {form.method !== 'cash' && (
          <Field
            label={form.method === 'cheque' ? 'Cheque number' : form.method === 'upi' ? 'UPI transaction ref. (optional)' : 'Bank reference / UTR'}
            required={form.method !== 'upi'}
            className="sm:col-span-2"
            error={err('reference_no')}
          >
            <Input value={form.reference_no} onChange={(e) => set('reference_no', e.target.value)} maxLength={100} />
          </Field>
        )}
        <Field label="Reason" required className="sm:col-span-2" error={err('reason')} hint="For example: day book shows ₹2,300 by GPay to Amal on 1 Dec.">
          <Textarea rows={2} value={form.reason} onChange={(e) => set('reason', e.target.value)} maxLength={500} />
        </Field>
      </div>
    </Modal>
  );
}
