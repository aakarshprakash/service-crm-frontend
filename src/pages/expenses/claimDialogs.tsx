import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useLookups } from '@/lib/hooks';
import { date, money, toMajor, toMinor, today } from '@/lib/format';
import type { ExpenseClaim, ExpenseMethod } from '@/lib/types';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { WalletNote, cashPart, type WalletSplit } from './WalletNote';

export const METHODS: [ExpenseMethod, string][] = [['cash', 'Cash'], ['upi', 'UPI'], ['bank_transfer', 'Bank transfer'], ['cheque', 'Cheque']];

/** A technician's expense needs no payment: it goes on their running balance with the company. */
const BALANCE_NOTE = 'Booked as an expense and taken off what they hand over. If they spent more than they hold, the office owes them the rest.';

/** What approving does: the office wallet pays its part first, and only the rest comes off the hand-over. */
function approveNote(c: WalletSplit) {
  if (!c.wallet_amount) return BALANCE_NOTE;
  const rest = cashPart(c);
  return rest
    ? `Booked as an expense. ${money(c.wallet_amount)} is paid from their office wallet, and ${money(rest)} is taken off what they hand over.`
    : `Booked as an expense and paid from their office wallet. What they hand over doesn’t change.`;
}

function rejectNote(c: WalletSplit) {
  const rest = cashPart(c);
  const back = `${money(c.wallet_amount ?? 0)} goes back to their office wallet`;
  if (!c.wallet_amount) return 'It comes off their balance: they hand over that much more, or the office owes them that much less.';
  return rest ? `${back}, and they hand over ${money(rest)} more.` : `${back}. What they hand over doesn’t change.`;
}

function MethodSelect({ value, onChange }: { value: ExpenseMethod; onChange: (v: ExpenseMethod) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as ExpenseMethod)}>
      {METHODS.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </Select>
  );
}

/** A decision on a claim also changes the cash a technician has to hand over, so the cash screens reload too. */
const CLAIM_KEYS = [['expense-claims'], ['expenses'], ['books'], ['cash-summary'], ['cash-closes'], ['cash-close'], ['cash-overview'], ['wallet']];

/** What the approve / reject dialog needs to know about a claim. */
export type ClaimToDecide = Pick<ExpenseClaim, 'id' | 'claim_date' | 'amount' | 'wallet_amount' | 'paid_from' | 'description' | 'receipt_url' | 'cash_close_id' | 'user' | 'category'>;

export function DecideDialog({ claim, action, onClose }: { claim: ClaimToDecide; action: 'approve' | 'reject'; onClose: () => void }) {
  const [method, setMethod] = useState<ExpenseMethod>('cash');
  const [note, setNote] = useState('');
  const approve = action === 'approve';
  const m = useApiMutation(
    () =>
      api.post(`/expense-claims/${claim.id}/${action}`, approve ? { payment_method: claim.paid_from === 'own_money' ? method : undefined, note: note || undefined } : { note }),
    { invalidate: CLAIM_KEYS, toastValidation: false, onSuccess: onClose },
  );
  return (
    <Modal
      open
      onClose={onClose}
      title={approve ? 'Approve expense claim' : 'Reject expense claim'}
      description={`${claim.user?.name} · ${claim.category?.name} · ${money(claim.amount)} · ${date(claim.claim_date)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={approve ? 'success' : 'danger'} loading={m.isPending} onClick={() => m.mutate(undefined)}>
            {approve ? 'Approve' : 'Reject'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {claim.receipt_url && (
          <a href={claim.receipt_url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-slate-200">
            <img src={claim.receipt_url} alt="Receipt" className="max-h-64 w-full object-contain" />
          </a>
        )}
        {claim.description && <p className="text-sm text-slate-700">“{claim.description}”</p>}
        {approve && claim.paid_from === 'cash_in_hand' && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{approveNote(claim)}</p>}
        {approve && claim.paid_from === 'own_money' && (
          <Field label="Reimbursed by" required error={fieldError(m.error, 'payment_method')}>
            <MethodSelect value={method} onChange={setMethod} />
          </Field>
        )}
        {!approve && claim.paid_from === 'cash_in_hand' && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{rejectNote(claim)}</p>
        )}
        <Field label={approve ? 'Note (optional)' : 'Reason'} required={!approve} error={fieldError(m.error, 'note') ?? fieldError(m.error, 'claim')}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
      </div>
    </Modal>
  );
}

/** Approve one person's pending claims in one step. All are booked, or none if one can't be. */
export function ApproveGroupDialog({ claims, onClose }: { claims: ExpenseClaim[]; onClose: () => void }) {
  const [method, setMethod] = useState<ExpenseMethod>('cash');
  const [note, setNote] = useState('');
  const toReimburse = claims.filter((c) => c.paid_from === 'own_money');
  const total = claims.reduce((a, c) => a + c.amount, 0);
  const m = useApiMutation(
    () => api.post('/expense-claims/approve-group', { ids: claims.map((c) => c.id), payment_method: toReimburse.length ? method : undefined, note: note || undefined }),
    { invalidate: CLAIM_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const problem = fieldError(m.error, 'claim') ?? fieldError(m.error, 'ids');
  const fromWallet = claims.reduce((a, c) => a + (c.wallet_amount ?? 0), 0);
  return (
    <Modal
      open
      onClose={onClose}
      title={claims.length > 1 ? `Approve ${claims.length} expense claims` : 'Approve expense claim'}
      description={`${claims[0].user?.name} · ${money(total)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="success" loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Approve all
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
          {claims.map((c) => (
            <li key={c.id} className="flex justify-between gap-3 px-3 py-2">
              <span className="truncate">
                {date(c.claim_date)} · {c.category?.name}
                <WalletNote claim={c} className="ml-2" />
              </span>
              <span className="shrink-0 tabular-nums">{money(c.amount)}</span>
            </li>
          ))}
        </ul>
        {!toReimburse.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{approveNote({ amount: total, wallet_amount: fromWallet })}</p>}
        {toReimburse.length > 0 && (
          <Field label="Reimbursed by" required error={fieldError(m.error, 'payment_method')}>
            <MethodSelect value={method} onChange={setMethod} />
          </Field>
        )}
        <Field label="Note (optional)" error={fieldError(m.error, 'note')}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
        {problem && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{problem} Nothing was approved.</p>}
      </div>
    </Modal>
  );
}

/** Correct a claim that is still waiting: wrong amount, category or date. */
export function EditClaimDialog({ claim, onClose }: { claim: ExpenseClaim; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const [form, setForm] = useState({
    expense_category_id: String(claim.expense_category_id),
    amount: toMajor(claim.amount),
    claim_date: claim.claim_date,
    description: claim.description ?? '',
  });
  const set = (k: keyof typeof form, v: string) => setForm((s) => ({ ...s, [k]: v }));
  const m = useApiMutation(
    () => api.patch(`/expense-claims/${claim.id}`, { ...form, expense_category_id: Number(form.expense_category_id), amount: toMinor(form.amount), description: form.description.trim() || null }),
    { invalidate: CLAIM_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const categories = lookups?.expense_categories ?? [];
  // Keep a deactivated category selectable when editing an old claim.
  const showOld = claim.category && !categories.some((c) => c.id === claim.category!.id);

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit expense claim"
      description={claim.user?.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" required error={e('claim_date')}>
          <Input type="date" value={form.claim_date} max={today()} onChange={(ev) => set('claim_date', ev.target.value)} />
        </Field>
        <Field label="Amount" required error={e('amount')}>
          <Input inputMode="decimal" value={form.amount} onChange={(ev) => set('amount', ev.target.value.replace(/[^\d.]/g, ''))} />
        </Field>
        <Field label="Category" required error={e('expense_category_id')}>
          <Select value={form.expense_category_id} onChange={(ev) => set('expense_category_id', ev.target.value)}>
            {showOld && <option value={claim.category!.id}>{claim.category!.name}</option>}
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Description" className="sm:col-span-2" error={e('description') ?? e('claim')}>
          <Textarea rows={2} value={form.description} maxLength={500} onChange={(ev) => set('description', ev.target.value)} />
        </Field>
        {!!claim.wallet_amount && (
          <p className="rounded-lg bg-violet-50 p-3 text-sm text-violet-900 sm:col-span-2">
            <WalletNote claim={claim} className="text-sm" />. If you change the amount, their wallet pays first again.
          </p>
        )}
        {claim.cash_close_id && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 sm:col-span-2">This claim is part of a submitted cash close. Changing the amount also changes the cash the technician must hand over.</p>
        )}
      </div>
    </Modal>
  );
}

/**
 * The office records what a technician spent, from the popup where their cash is settled. Saved as approved.
 * `closeId` is the handover waiting to be checked, which the expense then comes off.
 */
export function AddExpenseDialog({ technician, day, closeId, waiting, wallet = 0, onClose }: { technician: { id: number; name: string }; day: string; closeId: number | null; waiting: number[]; /** Free in their office wallet. */ wallet?: number; onClose: () => void }) {
  const { data: lookups, isError: noLookups } = useLookups();
  const [form, setForm] = useState({ expense_category_id: '', amount: '', claim_date: day, paid_by: 'cash', description: '' });
  const set = (k: keyof typeof form, v: string) => setForm((s) => ({ ...s, [k]: v }));
  // What they spent comes off their balance, and so does an expense the office enters for them.
  const [whose, setWhose] = useState('technician');
  const office = whose === 'office';
  const m = useApiMutation(
    () => {
      const common = { user_id: technician.id, expense_category_id: Number(form.expense_category_id) || null, amount: toMinor(form.amount), description: form.description.trim() || null };
      return office
        ? api.post('/expenses', { ...common, expense_date: form.claim_date, payment_method: form.paid_by, cash_close_id: closeId })
        : api.post('/expense-claims', { ...common, claim_date: form.claim_date, paid_by: form.paid_by, cash_close_id: closeId });
    },
    { invalidate: [...CLAIM_KEYS, ['office-day-close']], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  // The same amount already waiting is likely the same bill: approving that one avoids booking it twice.
  const alreadyWaiting = !!form.amount && waiting.includes(toMinor(form.amount));

  return (
    <Modal
      open
      onClose={onClose}
      title="Add expense"
      description={office ? `Money the office gave ${technician.name}. It is taken off what they hand over.` : `For ${technician.name}. Saved as approved. ${wallet ? `Their office wallet pays first (${money(wallet)} free), and the rest` : 'It'} is taken off what they hand over.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!form.expense_category_id || !form.amount} onClick={() => m.mutate(undefined)}>
            Add expense
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Whose expense is this?" required className="sm:col-span-2">
          <Select value={whose} onChange={(ev) => setWhose(ev.target.value)}>
            <option value="technician">{technician.name} spent it</option>
            <option value="office">Office gave it to {technician.name}</option>
          </Select>
        </Field>
        <Field label="Category" required error={e('expense_category_id') ?? (noLookups && !lookups ? 'Categories didn’t load. Close this and open it again.' : undefined)}>
          <Select value={form.expense_category_id} onChange={(ev) => set('expense_category_id', ev.target.value)}>
            <option value="">{lookups || noLookups ? 'Select…' : 'Loading…'}</option>
            {lookups?.expense_categories?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount" required error={e('amount')}>
          <Input inputMode="decimal" value={form.amount} onChange={(ev) => set('amount', ev.target.value.replace(/[^\d.]/g, ''))} />
        </Field>
        <Field label="Date" required error={e('claim_date') ?? e('expense_date')}>
          <Input type="date" value={form.claim_date} max={day} onChange={(ev) => set('claim_date', ev.target.value)} />
        </Field>
        <Field label="Paid by" required error={e('paid_by') ?? e('payment_method')}>
          <Select value={form.paid_by} onChange={(ev) => set('paid_by', ev.target.value)}>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="cheque">Cheque</option>
            <option value="bank_transfer">Bank transfer</option>
          </Select>
        </Field>
        <Field label="Note" className="sm:col-span-2" error={e('description') ?? e('claim') ?? e('user_id')}>
          <Textarea rows={2} value={form.description} maxLength={500} onChange={(ev) => set('description', ev.target.value)} />
        </Field>
        {alreadyWaiting && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">A claim of {money(toMinor(form.amount))} from {technician.name} is already waiting. If it is the same bill, approve that one instead.</p>
        )}
      </div>
    </Modal>
  );
}

/** Undo an approval: the expense it booked is removed and the claim waits for a decision again. */
export function RevertClaimDialog({ claim, onClose }: { claim: ClaimToDecide; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const m = useApiMutation(() => api.post(`/expense-claims/${claim.id}/revert`, { reason }), { invalidate: CLAIM_KEYS, toastValidation: false, onSuccess: onClose });
  const problem = fieldError(m.error, 'claim');
  return (
    <Modal
      open
      onClose={onClose}
      title="Revert this approval?"
      description={`${claim.user?.name} · ${claim.category?.name} · ${money(claim.amount)} · ${date(claim.claim_date)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button variant="danger" loading={m.isPending} disabled={reason.trim().length < 3} onClick={() => m.mutate(undefined)}>
            Revert approval
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 font-medium text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {money(claim.amount)} already booked as an expense will be taken out of the books.
        </p>
        <ul className="list-disc space-y-1 rounded-lg bg-slate-50 py-3 pl-8 pr-3 text-slate-700">
          <li>The claim goes back to waiting, so it can be approved or rejected again.</li>
          {claim.paid_from === 'cash_in_hand' && cashPart(claim) > 0 && <li>It stays on their balance until it is rejected, so what they hand over doesn’t change.</li>}
          {!!claim.wallet_amount && <li>{money(claim.wallet_amount)} goes back into their office wallet, held for this claim until it is decided.</li>}
          <li>{claim.user?.name ?? 'The claimant'} is told it is back for approval.</li>
        </ul>
        {problem && <p className="rounded-lg bg-red-50 p-3 text-red-700">{problem}</p>}
        <Field label="Why is it being reverted?" required error={fieldError(m.error, 'reason')} hint="Kept in the audit log.">
          <Textarea rows={2} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
