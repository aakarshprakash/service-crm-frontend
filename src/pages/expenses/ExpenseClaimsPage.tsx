import { useState } from 'react';
import { Link } from 'react-router';
import { Check, ImageIcon, X } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useListQuery, useStaffOptions } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import type { ExpenseClaim, ExpenseMethod } from '@/lib/types';
import { Badge, Button, Card, DataTable, EmptyState, Field, FilterBar, Modal, PageHeader, Pagination, Select, StatCard, Tabs, Textarea } from '@/components/ui';
import { MoneyOutTabs } from '@/pages/accounts/accountsTabs';
import { Choice } from '@/pages/invoices/walkin/BillSide';

const STATUS_TONE = { pending: 'amber', approved: 'green', rejected: 'red' } as const;
const METHODS: [ExpenseMethod, string][] = [['cash', 'Cash'], ['upi', 'UPI'], ['bank_transfer', 'Bank transfer'], ['cheque', 'Cheque']];

/**
 * Expense claims from technicians and staff. Approving books the expense; claims paid
 * from collected cash were already deducted from the technician's cash close.
 */
export default function ExpenseClaimsPage() {
  // "By staff" shows each person's claims together, so a page holds as many as the server allows.
  const list = useListQuery<ExpenseClaim>('expense-claims', '/expense-claims', { status: 'pending' }, ({ view, ...f }) => ({
    ...f,
    status: f.status === 'all' ? undefined : f.status,
    per_page: view === 'staff' ? '50' : f.per_page,
  }));
  const [approvingGroup, setApprovingGroup] = useState<ExpenseClaim[] | null>(null);
  const { data: staff } = useStaffOptions();
  const [deciding, setDeciding] = useState<{ claim: ExpenseClaim; action: 'approve' | 'reject' } | null>(null);
  const f = list.filters;
  const meta = list.data?.meta as { pending_count?: number; pending_amount?: number } | undefined;

  return (
    <>
      <PageHeader title="Expenses" description="What technicians and staff spent in the field and sent from the app. Approving a claim records it as an expense." />
      <MoneyOutTabs current="claims" />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Waiting for approval" value={meta?.pending_count ?? 0} tone="amber" />
        <StatCard label="Pending amount" value={money(meta?.pending_amount ?? 0)} tone="slate" />
      </div>
      <Card padded={false}>
        <Tabs
          className="px-3"
          value={(f.status ?? 'pending') as 'pending' | 'approved' | 'rejected' | 'all'}
          onChange={(v) => list.setFilter('status', v)}
          tabs={[
            { value: 'pending', label: 'Pending', count: meta?.pending_count || undefined },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
            { value: 'all', label: 'All' },
          ]}
        />
        <FilterBar>
          <Select value={f.user_id ?? ''} onChange={(e) => list.setFilter('user_id', e.target.value)} className="sm:w-56" aria-label="Staff member">
            <option value="">All staff</option>
            {staff?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <div className="sm:w-56">
            <Choice
              label="View"
              value={f.view === 'staff' ? 'staff' : 'list'}
              onChange={(v) => list.setFilter('view', v === 'staff' ? 'staff' : null)}
              options={[
                ['list', 'List'],
                ['staff', 'By staff'],
              ]}
            />
          </div>
        </FilterBar>
        {f.view === 'staff' ? (
          <StaffGroups claims={list.data?.data} loading={list.isFetching} onDecide={(claim, action) => setDeciding({ claim, action })} onApproveAll={setApprovingGroup} />
        ) : (
        <DataTable
          rows={list.data?.data}
          loading={list.isFetching}
          empty={<EmptyState title={f.status === 'pending' || !f.status ? 'No claims waiting' : 'No claims'} message="Technicians add expenses from the mobile app (My cash → Expenses)." />}
          columns={[
            { key: 'date', header: 'Date', render: (c) => <span className="font-medium text-slate-900">{date(c.claim_date)}</span> },
            {
              key: 'who',
              header: 'Staff',
              render: (c) => (
                <div>
                  <p>{c.user?.name}</p>
                  <p className="text-xs text-slate-500">{c.paid_from === 'cash_in_hand' ? 'From collected cash' : 'Own money · reimburse'}</p>
                </div>
              ),
            },
            {
              key: 'what',
              header: 'Expense',
              render: (c) => (
                <div>
                  <p>
                    {c.category?.name}
                    {c.job && (
                      <Link to={`/jobs/${c.job.id}`} className="ml-2 text-xs text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                        {c.job.crm_call_id}
                      </Link>
                    )}
                  </p>
                  {c.description && <p className="max-w-xs truncate text-xs text-slate-500">{c.description}</p>}
                  {c.status === 'rejected' && c.decision_note && <p className="text-xs text-red-700">Rejected: {c.decision_note}</p>}
                </div>
              ),
            },
            {
              key: 'receipt',
              header: 'Receipt',
              hideOnMobile: true,
              render: (c) =>
                c.receipt_url ? (
                  <a href={c.receipt_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                    <ImageIcon className="h-4 w-4" /> View
                  </a>
                ) : (
                  <span className="text-slate-400">—</span>
                ),
            },
            { key: 'status', header: 'Status', render: (c) => <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge> },
            { key: 'amt', header: 'Amount', render: (c) => <span className="font-medium">{money(c.amount)}</span>, className: 'text-right tabular-nums', headerClassName: 'text-right' },
            {
              key: 'act',
              header: '',
              className: 'text-right',
              render: (c) =>
                c.status === 'pending' ? (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => setDeciding({ claim: c, action: 'approve' })}>
                      Approve
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-600" aria-label="Reject" onClick={() => setDeciding({ claim: c, action: 'reject' })}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">{c.decider?.name}</span>
                ),
            },
          ]}
        />
        )}
        <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
      </Card>
      {deciding && <DecideDialog claim={deciding.claim} action={deciding.action} onClose={() => setDeciding(null)} />}
      {approvingGroup && <ApproveGroupDialog claims={approvingGroup} onClose={() => setApprovingGroup(null)} />}
    </>
  );
}

/** Claims grouped by the person who sent them, so the office can check one person's spending and approve it together. */
function StaffGroups({ claims, loading, onDecide, onApproveAll }: {
  claims: ExpenseClaim[] | undefined;
  loading: boolean;
  onDecide: (claim: ExpenseClaim, action: 'approve' | 'reject') => void;
  onApproveAll: (claims: ExpenseClaim[]) => void;
}) {
  if (!claims) return <p className="px-5 py-10 text-center text-sm text-slate-500">{loading ? 'Loading…' : ''}</p>;
  if (!claims.length) return <EmptyState title="No claims" message="Technicians add expenses from the mobile app (My cash → Expenses)." />;

  const groups = new Map<number, ExpenseClaim[]>();
  claims.forEach((c) => groups.set(c.user_id, [...(groups.get(c.user_id) ?? []), c]));

  return (
    <div className="divide-y divide-slate-100">
      {[...groups.values()].map((group) => {
        const pending = group.filter((c) => c.status === 'pending');
        const pendingTotal = pending.reduce((a, c) => a + c.amount, 0);
        return (
          <section key={group[0].user_id} className="px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium text-slate-900">{group[0].user?.name}</p>
                <p className="text-xs text-slate-500">
                  {group.length} claim{group.length > 1 ? 's' : ''} · {money(group.reduce((a, c) => a + c.amount, 0))}
                  {pending.length > 0 && pending.length < group.length && ` · ${pending.length} waiting`}
                </p>
              </div>
              {pending.length > 0 && (
                <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => onApproveAll(pending)}>
                  {pending.length > 1 ? `Approve all ${pending.length} · ${money(pendingTotal)}` : `Approve · ${money(pendingTotal)}`}
                </Button>
              )}
            </div>
            <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {group.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <span className="w-20 shrink-0 text-slate-500">{date(c.claim_date)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      {c.category?.name}
                      {c.job && (
                        <Link to={`/jobs/${c.job.id}`} className="ml-2 text-xs text-brand-700 hover:underline">
                          {c.job.crm_call_id}
                        </Link>
                      )}
                      <span className="ml-2 text-xs text-slate-500">{c.paid_from === 'cash_in_hand' ? 'From collected cash' : 'Own money'}</span>
                    </p>
                    {c.description && <p className="truncate text-xs text-slate-500">{c.description}</p>}
                  </div>
                  {c.receipt_url && (
                    <a href={c.receipt_url} target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1 text-xs text-brand-700 hover:underline sm:inline-flex">
                      <ImageIcon className="h-3.5 w-3.5" /> Receipt
                    </a>
                  )}
                  <span className="shrink-0 font-medium tabular-nums">{money(c.amount)}</span>
                  {c.status === 'pending' ? (
                    <Button size="sm" variant="ghost" className="text-red-600" aria-label="Reject" onClick={() => onDecide(c, 'reject')}>
                      <X className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Approve one person's pending claims in one step. All are booked, or none if one can't be. */
function ApproveGroupDialog({ claims, onClose }: { claims: ExpenseClaim[]; onClose: () => void }) {
  const [method, setMethod] = useState<ExpenseMethod>('cash');
  const [note, setNote] = useState('');
  const ownMoney = claims.filter((c) => c.paid_from === 'own_money');
  const total = claims.reduce((a, c) => a + c.amount, 0);
  const m = useApiMutation(
    () => api.post('/expense-claims/approve-group', { ids: claims.map((c) => c.id), payment_method: ownMoney.length ? method : undefined, note: note || undefined }),
    { invalidate: [['expense-claims'], ['expenses'], ['books'], ['cash-summary']], toastValidation: false, onSuccess: onClose },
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

/** What the approve / reject dialog needs to know about a claim. */
export type ClaimToDecide = Pick<ExpenseClaim, 'id' | 'claim_date' | 'amount' | 'paid_from' | 'description' | 'receipt_url' | 'cash_close_id' | 'user' | 'category'>;

export function DecideDialog({ claim, action, onClose }: { claim: ClaimToDecide; action: 'approve' | 'reject'; onClose: () => void }) {
  const [method, setMethod] = useState<ExpenseMethod>('cash');
  const [note, setNote] = useState('');
  const approve = action === 'approve';
  const m = useApiMutation(
    () =>
      api.post(`/expense-claims/${claim.id}/${action}`, approve ? { payment_method: claim.paid_from === 'own_money' ? method : undefined, note: note || undefined } : { note }),
    // A decision also changes the cash the technician has to hand over, so the cash screens reload too.
    { invalidate: [['expense-claims'], ['expenses'], ['books'], ['cash-summary'], ['cash-closes'], ['cash-close'], ['cash-overview']], toastValidation: false, onSuccess: onClose },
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
