import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import type { ExpenseClaim, ExpenseMethod } from '@/lib/types';
import { Button, Field, Modal, Select, Textarea } from '@/components/ui';

export const METHODS: [ExpenseMethod, string][] = [['cash', 'Cash'], ['upi', 'UPI'], ['bank_transfer', 'Bank transfer'], ['cheque', 'Cheque']];

/** A decision on a claim also changes the cash a technician has to hand over, so the cash screens reload too. */
const CLAIM_KEYS = [['expense-claims'], ['expenses'], ['books'], ['cash-summary'], ['cash-closes'], ['cash-close'], ['cash-overview']];

/** What the approve / reject dialog needs to know about a claim. */
export type ClaimToDecide = Pick<ExpenseClaim, 'id' | 'claim_date' | 'amount' | 'paid_from' | 'description' | 'receipt_url' | 'cash_close_id' | 'user' | 'category'>;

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
        {approve && claim.paid_from === 'cash_in_hand' && (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Paid from the cash the technician collected. It is recorded as a cash expense and {claim.cash_close_id ? 'was already deducted from their cash close' : 'is deducted from the cash they hand over'}.</p>
        )}
        {approve && claim.paid_from === 'own_money' && (
          <Field label="Reimbursed by" required error={fieldError(m.error, 'payment_method')}>
            <Select value={method} onChange={(e) => setMethod(e.target.value as ExpenseMethod)}>
              {METHODS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!approve && claim.cash_close_id && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">This amount was deducted from the technician’s cash close. Rejecting adds it back to the cash they must hand over.</p>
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
  const ownMoney = claims.filter((c) => c.paid_from === 'own_money');
  const total = claims.reduce((a, c) => a + c.amount, 0);
  const m = useApiMutation(
    () => api.post('/expense-claims/approve-group', { ids: claims.map((c) => c.id), payment_method: ownMoney.length ? method : undefined, note: note || undefined }),
    { invalidate: CLAIM_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const problem = fieldError(m.error, 'claim') ?? fieldError(m.error, 'ids');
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
              </span>
              <span className="shrink-0 tabular-nums">{money(c.amount)}</span>
            </li>
          ))}
        </ul>
        {ownMoney.length > 0 && (
          <Field
            label="Reimbursed by"
            required
            error={fieldError(m.error, 'payment_method')}
            hint={ownMoney.length < claims.length ? `For the ${ownMoney.length} claim${ownMoney.length > 1 ? 's' : ''} paid from their own money. The rest came from collected cash.` : undefined}
          >
            <Select value={method} onChange={(e) => setMethod(e.target.value as ExpenseMethod)}>
              {METHODS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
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

/** Undo an approval: the expense it booked is removed and the claim waits for a decision again. */
export function RevertClaimDialog({ claim, onClose }: { claim: ExpenseClaim; onClose: () => void }) {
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
          {claim.paid_from === 'cash_in_hand' && <li>It stays deducted from the technician’s cash until it is rejected, so the cash they hand over doesn’t change.</li>}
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
