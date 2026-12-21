import { useState } from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { calendarDay, date, money, today, toMajor, toMinor } from '@/lib/format';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import type { Invoice, Named, Payment } from '@/lib/types';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { paymentDefaults } from './paymentDefaults';

const METHODS = [['cash', 'Cash'], ['upi', 'UPI / GPay'], ['cheque', 'Cheque'], ['bank_transfer', 'Bank transfer']] as const;
const amountOnly = (v: string) => v.replace(/[^\d.]/g, '');
const refLabel = (method: string) => (method === 'cheque' ? 'Cheque number' : method === 'upi' ? 'UPI transaction ref. (optional)' : 'Bank reference / UTR');

/** Who took the money: a technician (it counts as cash they hold), or the office. */
function CollectorField({ value, onChange, keep, error }: { value: string; onChange: (v: string) => void; keep: Named | null; error?: string }) {
  const { data: techs } = useStaffOptions('technician');
  // Someone no longer on the list (left, or office staff) still shows as who collected it.
  const people = keep && !techs?.some((t) => t.id === keep.id) ? [keep, ...(techs ?? [])] : techs ?? [];
  return (
    <Field label="Collected by" error={error} hint={value ? 'Cash counts as money this person holds until they hand it over.' : 'The customer paid at the office.'}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Office</option>
        {people.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Offline collection: cash, UPI, part of each, cheque or bank transfer, with receipt numbers made by the server. */
export function RecordPayment({ invoice, onClose, technician }: { invoice: Invoice; onClose: () => void; technician?: boolean }) {
  const { user } = useAuth();
  const [start] = useState(() => paymentDefaults(invoice));
  const [form, setForm] = useState({
    amount: toMajor(invoice.balance_amount), method: '', upi: '', reference_no: '', remarks: '', paid_at: start.day, collected_by: start.technician ? String(start.technician.id) : '',
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const both = form.method === 'cash_upi';
  const cashPart = toMinor(form.amount) - toMinor(form.upi);
  const m = useApiMutation(
    () =>
      api.post(technician ? `/invoices/${invoice.id}/collect` : `/invoices/${invoice.id}/pay`, {
        amount: toMinor(form.amount),
        method: both ? 'cash' : form.method,
        reference_no: both ? null : form.reference_no || null,
        ...(both && { upi_amount: toMinor(form.upi), upi_reference: form.reference_no || null }),
        ...(!technician && { remarks: form.remarks || null, paid_at: form.paid_at, collected_by: form.collected_by ? Number(form.collected_by) : null }),
      }),
    { invalidate: [['invoice', String(invoice.id)], ['invoices'], ['job'], ['tech-job'], ['books']], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const ready = !!form.method && toMinor(form.amount) > 0 && (technician || !!form.paid_at) && (!both || (toMinor(form.upi) > 0 && cashPart > 0));

  return (
    <Modal
      open
      onClose={onClose}
      title="Record payment"
      description={`Balance due ${money(invoice.balance_amount)}. A receipt number is generated automatically.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!ready} onClick={() => m.mutate(undefined)}>
            Save payment
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount" required error={e('amount')}>
          <Input inputMode="decimal" value={form.amount} onChange={(ev) => set({ amount: amountOnly(ev.target.value) })} />
        </Field>
        <Field label="How they paid" required error={e('method')}>
          <Select value={form.method} onChange={(ev) => set({ method: ev.target.value, upi: '', reference_no: '' })}>
            <option value="">Choose…</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI / GPay</option>
            <option value="cash_upi">Part cash, part UPI</option>
            <option value="cheque">Cheque</option>
            <option value="bank_transfer">Bank transfer</option>
          </Select>
        </Field>
        {both && (
          <Field label="Paid by UPI" required error={e('upi_amount')} hint={toMinor(form.upi) > 0 && cashPart > 0 ? `The other ${money(cashPart)} is cash.` : 'Must be less than the amount.'}>
            <Input inputMode="decimal" value={form.upi} onChange={(ev) => set({ upi: amountOnly(ev.target.value) })} />
          </Field>
        )}
        {form.method && form.method !== 'cash' && (
          <Field label={refLabel(both ? 'upi' : form.method)} required={!both && form.method !== 'upi'} className={both ? undefined : 'sm:col-span-2'} error={e('reference_no') ?? e('upi_reference')}>
            <Input value={form.reference_no} onChange={(ev) => set({ reference_no: ev.target.value })} maxLength={100} />
          </Field>
        )}
        {!technician && (
          <>
            <Field
              label="Received on"
              required
              error={e('paid_at')}
              hint={
                form.paid_at !== start.day || !start.first
                  ? 'The day the customer paid. The register shows the money on this day.'
                  : invoice.job_id
                    ? `${date(start.day)} is the day the visit closed. Change it if they paid on another day.`
                    : 'The day on the bill. Change it if they paid on another day.'
              }
            >
              <Input type="date" value={form.paid_at} max={today()} onChange={(ev) => set({ paid_at: ev.target.value })} />
            </Field>
            <CollectorField value={form.collected_by} onChange={(v) => set({ collected_by: v })} keep={start.technician} error={e('collected_by')} />
            <Field label="Remarks" className="sm:col-span-2" error={e('remarks')}>
              <Textarea rows={2} value={form.remarks} onChange={(ev) => set({ remarks: ev.target.value })} maxLength={500} />
            </Field>
            <p className="text-xs text-slate-500 sm:col-span-2">Entered by {user?.name}. Saved with the payment.</p>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Put right a receipt typed wrong. The amount received stays the same; it can be split between two ways of paying. */
export function CorrectPayment({ invoiceId, payment, onClose }: { invoiceId: number; payment: Payment; onClose: () => void }) {
  const [form, setForm] = useState({
    paid_on: payment.paid_at ? calendarDay(payment.paid_at) : today(),
    collected_by: payment.collector ? String(payment.collector.id) : '',
    method: payment.method as string,
    reference_no: payment.reference_no ?? '',
    split_method: '',
    split_amount: '',
    split_reference: '',
    reason: '',
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const splitting = !!form.split_method;
  const rest = payment.amount - toMinor(form.split_amount);
  const m = useApiMutation(
    () =>
      api.patch(`/payments/${payment.id}`, {
        paid_on: form.paid_on,
        collected_by: form.collected_by ? Number(form.collected_by) : null,
        method: form.method,
        reference_no: form.method === 'cash' ? null : form.reference_no || null,
        split_amount: splitting ? toMinor(form.split_amount) : null,
        split_method: splitting ? form.split_method : null,
        split_reference: splitting ? form.split_reference || null : null,
        reason: form.reason.trim(),
      }),
    { invalidate: [['invoice', String(invoiceId)], ['invoices'], ['job'], ['books']], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const ready = !!form.paid_on && form.reason.trim().length >= 5 && (!splitting || (toMinor(form.split_amount) > 0 && rest > 0));

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={`Correct receipt ${payment.receipt_number ?? ''}`}
      description={`${money(payment.amount)} received. The amount can’t be changed here. What you change is kept in the history.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!ready} onClick={() => m.mutate(undefined)}>
            Save correction
          </Button>
        </>
      }
    >
      {e('payment') && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{e('payment')}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Received on" required error={e('paid_on')}>
          <Input type="date" value={form.paid_on} max={today()} onChange={(ev) => set({ paid_on: ev.target.value })} />
        </Field>
        <CollectorField value={form.collected_by} onChange={(v) => set({ collected_by: v })} keep={payment.collector ?? null} error={e('collected_by')} />
        <Field label={splitting ? `First part: ${money(Math.max(0, rest))}` : 'How they paid'} required error={e('method')}>
          <Select value={form.method} onChange={(ev) => set({ method: ev.target.value, split_method: ev.target.value === form.split_method ? '' : form.split_method })}>
            {METHODS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        {form.method !== 'cash' ? (
          <Field label={refLabel(form.method)} required={form.method !== 'upi'} error={e('reference_no')}>
            <Input value={form.reference_no} maxLength={100} onChange={(ev) => set({ reference_no: ev.target.value })} />
          </Field>
        ) : (
          <span className="hidden sm:block" />
        )}
        <Field label="Part of it paid another way" hint={splitting ? 'This part gets its own receipt number.' : undefined} error={e('split_method')}>
          <Select value={form.split_method} onChange={(ev) => set({ split_method: ev.target.value })}>
            <option value="">No, all one way</option>
            {METHODS.filter(([v]) => v !== form.method).map(([v, l]) => (
              <option key={v} value={v}>
                Yes, part by {l}
              </option>
            ))}
          </Select>
        </Field>
        {splitting && (
          <Field label="How much" required error={e('split_amount')}>
            <Input inputMode="decimal" value={form.split_amount} onChange={(ev) => set({ split_amount: amountOnly(ev.target.value) })} />
          </Field>
        )}
        {splitting && form.split_method !== 'cash' && (
          <Field label={refLabel(form.split_method)} required={form.split_method !== 'upi'} className="sm:col-span-2" error={e('split_reference')}>
            <Input value={form.split_reference} maxLength={100} onChange={(ev) => set({ split_reference: ev.target.value })} />
          </Field>
        )}
        <Field label="Why is this being changed?" required className="sm:col-span-2" error={e('reason')}>
          <Textarea rows={2} value={form.reason} maxLength={300} placeholder="e.g. Customer paid by GPay, entered as cash" onChange={(ev) => set({ reason: ev.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

/** Move a bill to another day without opening its lines. */
export function ChangeInvoiceDate({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const was = calendarDay(invoice.generated_at);
  const [day, setDay] = useState(was);
  const m = useApiMutation(() => api.patch(`/invoices/${invoice.id}/date`, { invoice_date: day }), {
    invalidate: [['invoice', String(invoice.id)], ['invoices'], ['books']],
    toastValidation: false,
    onSuccess: onClose,
  });
  const otherMonth = !!day && day.slice(0, 7) !== was.slice(0, 7);
  return (
    <Modal
      open
      onClose={onClose}
      title="Change invoice date"
      description={`${invoice.invoice_number} is dated ${date(was)}. Its payments keep their own dates.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!day || day === was} onClick={() => m.mutate(undefined)}>
            Save date
          </Button>
        </>
      }
    >
      <Field label="Invoice date" required error={fieldError(m.error, 'invoice_date') ?? fieldError(m.error, 'invoice')}>
        <Input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} />
      </Field>
      {otherMonth && invoice.is_gst && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This is a GST bill moving to another month. The GST figures of both months change, so check whether either has already been filed.</p>
      )}
    </Modal>
  );
}
