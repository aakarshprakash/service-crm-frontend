import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Check, ImageIcon, Pencil, X } from 'lucide-react';
import { useListQuery, useLookups, useStaffOptions } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ExpenseClaim } from '@/lib/types';
import { Avatar, Badge, Button, Card, DataTable, EmptyState, FilterBar, Input, Pagination, Select, SegmentTick, segmentFocus, segmentItem, segmentTrack } from '@/components/ui';
import { ApproveGroupDialog, DecideDialog, EditClaimDialog, RevertClaimDialog } from './claimDialogs';
import { WalletNote, cashPart } from './WalletNote';

type Status = 'pending' | 'approved' | 'rejected' | 'all';
type Totals = Record<Exclude<Status, 'all'>, { count: number; amount: number }>;

const STATUS_TONE = { pending: 'amber', approved: 'green', rejected: 'red' } as const;
const STATUSES: { value: Status; label: string }[] = [
  { value: 'pending', label: 'Waiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
];
const FILTER_KEYS = ['user_id', 'category_id', 'from', 'to'];

/**
 * Expense claims with the office's decisions on them: approve, reject, or revert an approval. Used on the
 * Expenses screen (everyone's claims) and on Cash from technicians (technicians only), since a technician's
 * expense is taken off what they hand over.
 */
export function ClaimsPanel({ technicians = false }: { technicians?: boolean }) {
  const list = useListQuery<ExpenseClaim>('expense-claims', '/expense-claims', { status: 'pending' }, ({ view, claim, ...f }) => ({
    ...f,
    // ?claim= comes from a notification: show just that claim.
    id: claim,
    tab: undefined,
    status: f.status === 'all' ? undefined : f.status,
    role: technicians ? 'technician' : undefined,
    // "By person" shows each person's claims together, so a page holds as many as the server allows.
    per_page: view === 'staff' ? '50' : f.per_page,
  }));
  const { data: people } = useStaffOptions(technicians ? 'technician' : undefined);
  const { data: lookups } = useLookups();
  const [deciding, setDeciding] = useState<{ claim: ExpenseClaim; action: 'approve' | 'reject' } | null>(null);
  const [approvingGroup, setApprovingGroup] = useState<ExpenseClaim[] | null>(null);
  const [reverting, setReverting] = useState<ExpenseClaim | null>(null);
  const [editing, setEditing] = useState<ExpenseClaim | null>(null);
  const f = list.filters;
  const status = (f.status ?? 'pending') as Status;
  // With a single claim on screen the totals would be that claim's alone, so they are left out.
  const totals = f.claim ? undefined : (list.data?.meta as { totals?: Totals } | undefined)?.totals;
  const filtered = FILTER_KEYS.some((k) => f[k]);
  const person = technicians ? 'technician' : 'staff member';

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
        <div role="radiogroup" aria-label="Status" className={cn('inline-flex shrink-0 flex-wrap gap-1', segmentTrack)}>
          {STATUSES.map((s, i) => {
            const n = s.value === 'all' ? undefined : totals?.[s.value].count;
            return (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={status === s.value}
                {...segmentFocus(status === s.value, i, true)}
                onClick={() => list.setFilters({ status: s.value, claim: null })}
                className={segmentItem(status === s.value)}
              >
                <SegmentTick on={status === s.value} />
                {s.label}
                {!!n && <span className={cn('tabular-nums', status === s.value ? 'text-white/80' : 'text-slate-400')}>{n}</span>}
              </button>
            );
          })}
        </div>
        <div role="radiogroup" aria-label="View" className={cn('inline-flex shrink-0 gap-1', segmentTrack)}>
          {(['list', 'staff'] as const).map((v, i) => {
            const on = (f.view === 'staff' ? 'staff' : 'list') === v;
            return (
              <button key={v} type="button" role="radio" aria-checked={on} {...segmentFocus(on, i, true)} onClick={() => list.setFilter('view', v === 'staff' ? 'staff' : null)} className={segmentItem(on)}>
                <SegmentTick on={on} />
                {v === 'list' ? 'List' : technicians ? 'By technician' : 'By person'}
              </button>
            );
          })}
        </div>
        {totals && (
          <p className="text-sm text-slate-500 sm:ml-auto">
            <span className={totals.pending.amount ? 'font-semibold tabular-nums text-amber-800' : 'tabular-nums'}>{money(totals.pending.amount)}</span> waiting
            <span className="mx-2 text-slate-300" aria-hidden>|</span>
            <span className="font-semibold tabular-nums text-slate-900">{money(totals.approved.amount)}</span> approved
            {filtered && <span className="text-slate-400"> (filtered)</span>}
          </p>
        )}
      </div>
      <FilterBar>
        <Select value={f.user_id ?? ''} onChange={(e) => list.setFilter('user_id', e.target.value)} className="sm:w-44" aria-label={technicians ? 'Technician' : 'Staff member'}>
          <option value="">{technicians ? 'All technicians' : 'All staff'}</option>
          {people?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Select value={f.category_id ?? ''} onChange={(e) => list.setFilter('category_id', e.target.value)} className="sm:w-40" aria-label="Category">
          <option value="">All categories</option>
          {lookups?.expense_categories?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          From
          <Input type="date" value={f.from ?? ''} max={f.to || undefined} onChange={(e) => list.setFilter('from', e.target.value)} className="sm:w-36" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          To
          <Input type="date" value={f.to ?? ''} min={f.from || undefined} onChange={(e) => list.setFilter('to', e.target.value)} className="sm:w-36" />
        </label>
        {filtered && (
          <Button size="sm" variant="ghost" onClick={() => list.setFilters(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])))}>
            Clear filters
          </Button>
        )}
      </FilterBar>
      {f.claim && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-slate-700">
          <span>Showing the claim from your notification.</span>
          <Button size="sm" variant="secondary" onClick={() => list.setFilters({ claim: null, status: null })}>
            Show all claims
          </Button>
        </div>
      )}
      {f.view === 'staff' ? (
        <PersonGroups claims={list.data?.data} loading={list.isFetching} onDecide={(claim, action) => setDeciding({ claim, action })} onApproveAll={setApprovingGroup} onRevert={setReverting} onEdit={setEditing} />
      ) : (
        <DataTable
          rows={list.data?.data}
          loading={list.isFetching}
          empty={
            <EmptyState
              title={f.claim ? 'This claim is no longer here' : filtered ? 'No claims match these filters' : status === 'pending' ? 'No claims waiting' : 'No claims'}
              message={f.claim ? 'It may have been withdrawn or deleted.' : filtered ? 'Try a wider date range or clear the filters.' : `Each ${person} adds expenses from the mobile app (My cash → Expenses).`}
            />
          }
          columns={[
            { key: 'date', header: 'Date', render: (c) => <span className="whitespace-nowrap font-medium text-slate-900">{date(c.claim_date)}</span> },
            {
              key: 'who',
              header: technicians ? 'Technician' : 'Staff',
              render: (c) => (
                <span className="flex items-center gap-2.5">
                  <Avatar name={c.user?.name ?? '?'} className="hidden sm:inline-flex" />
                  <span className="min-w-0 max-w-[13rem]">
                    <span className="block truncate font-medium text-slate-900" title={c.user?.name}>{c.user?.name}</span>
                    <Handover claim={c} />
                  </span>
                </span>
              ),
            },
            {
              key: 'what',
              header: 'Expense',
              render: (c) => (
                <div className="min-w-[12rem]">
                  <p>
                    {c.category?.name}
                    {c.job && (
                      <Link to={`/jobs/${c.job.id}`} className="ml-2 text-xs text-brand-700 hover:underline">
                        {c.job.crm_call_id}
                      </Link>
                    )}
                    {c.receipt_url && (
                      <a href={c.receipt_url} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-xs text-brand-700 hover:underline">
                        <ImageIcon className="h-3.5 w-3.5" aria-hidden /> Receipt
                      </a>
                    )}
                  </p>
                  {c.description && <p className="max-w-xs truncate text-xs text-slate-500">{c.description}</p>}
                  <WalletNote claim={c} />
                  {c.decision_note && <p className={cn('max-w-xs truncate text-xs', c.status === 'rejected' ? 'text-red-700' : 'text-slate-500')}>{c.status === 'rejected' ? 'Rejected: ' : 'Note: '}{c.decision_note}</p>}
                  {c.status !== 'pending' && c.decider && (
                    <p className="text-xs text-slate-400">
                      {c.status === 'approved' ? 'Approved' : 'Rejected'} by {c.decider.name}
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: 'amt',
              header: 'Amount',
              className: 'whitespace-nowrap text-right tabular-nums',
              headerClassName: 'text-right',
              // On "All" the status sits under the amount rather than in a column of its own, so the actions stay in view.
              render: (c) => (
                <span className="flex flex-col items-end gap-1">
                  <span className="font-semibold">{money(c.amount)}</span>
                  {status === 'all' && <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>}
                </span>
              ),
            },
            {
              key: 'act',
              header: '',
              // Pinned to the right edge: on a narrow screen the table scrolls but the decision buttons stay in view.
              className: 'sticky right-0 whitespace-nowrap bg-white text-right',
              headerClassName: 'sticky right-0 bg-slate-50',
              render: (c) => <ClaimActions claim={c} onDecide={(action) => setDeciding({ claim: c, action })} onRevert={() => setReverting(c)} onEdit={() => setEditing(c)} />,
            },
          ]}
        />
      )}
      <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
      {deciding && <DecideDialog claim={deciding.claim} action={deciding.action} onClose={() => setDeciding(null)} />}
      {approvingGroup && <ApproveGroupDialog claims={approvingGroup} onClose={() => setApprovingGroup(null)} />}
      {editing && <EditClaimDialog claim={editing} onClose={() => setEditing(null)} />}
      {reverting && <RevertClaimDialog claim={reverting} onClose={() => setReverting(null)} />}
    </Card>
  );
}

/** For a technician's expense, the handover it was taken off (or that it is still to come). */
function Handover({ claim }: { claim: ExpenseClaim }) {
  // Paid entirely from the office wallet, it is on no handover.
  if (claim.paid_from === 'own_money' || !cashPart(claim)) return null;
  return (
    <span className="block text-xs text-slate-500">
      Off the{' '}
      {claim.cash_close ? (
        <Link to={`/accounts/cash-close/${claim.cash_close.id}`} className="text-brand-700 hover:underline">
          handover {date(claim.cash_close.close_date)}
        </Link>
      ) : (
        'next handover'
      )}
    </span>
  );
}

function ClaimActions({ claim, onDecide, onRevert, onEdit }: { claim: ExpenseClaim; onDecide: (action: 'approve' | 'reject') => void; onRevert: () => void; onEdit: () => void }) {
  if (claim.status === 'pending') {
    return (
      <span className="flex justify-end gap-1">
        <EditButton onClick={onEdit} />
        <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => onDecide('approve')}>
          Approve
        </Button>
        <Button size="sm" variant="ghost" className="text-red-600" aria-label="Reject" onClick={() => onDecide('reject')}>
          <X className="h-4 w-4" />
        </Button>
      </span>
    );
  }
  return claim.status === 'approved' ? <RevertButton onClick={onRevert} /> : null;
}

function EditButton({ onClick }: { onClick: () => void }) {
  return <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} aria-label="Edit" title="Edit this claim" onClick={onClick} />;
}

const REVERT_WARNING = 'Undo this approval: the booked expense is removed from the books and the claim goes back to waiting.';

/** Red, with a warning sign: reverting takes money out of the books. */
function RevertButton({ onClick, iconOnly = false }: { onClick: () => void; iconOnly?: boolean }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className="text-red-600 hover:bg-red-50 hover:text-red-700"
      icon={<AlertTriangle className="h-4 w-4" />}
      title={REVERT_WARNING}
      aria-label={iconOnly ? 'Revert approval' : undefined}
      onClick={onClick}
    >
      {iconOnly ? null : 'Revert'}
    </Button>
  );
}

/** Claims grouped by the person who sent them, so the office can check one person's spending and approve it together. */
function PersonGroups({ claims, loading, onDecide, onApproveAll, onRevert, onEdit }: {
  claims: ExpenseClaim[] | undefined;
  loading: boolean;
  onDecide: (claim: ExpenseClaim, action: 'approve' | 'reject') => void;
  onApproveAll: (claims: ExpenseClaim[]) => void;
  onRevert: (claim: ExpenseClaim) => void;
  onEdit: (claim: ExpenseClaim) => void;
}) {
  if (!claims) return <p className="px-5 py-10 text-center text-sm text-slate-500">{loading ? 'Loading…' : ''}</p>;
  if (!claims.length) return <EmptyState title="No claims" message="Claims sent from the mobile app (My cash → Expenses) appear here." />;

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
              <div className="flex items-center gap-2.5">
                <Avatar name={group[0].user?.name ?? '?'} />
                <div>
                  <p className="font-medium text-slate-900">{group[0].user?.name}</p>
                  <p className="text-xs text-slate-500">
                    {group.length} claim{group.length > 1 ? 's' : ''} · {money(group.reduce((a, c) => a + c.amount, 0))}
                    {pending.length > 0 && pending.length < group.length && ` · ${pending.length} waiting`}
                  </p>
                </div>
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
                    </p>
                    {c.description && <p className="truncate text-xs text-slate-500">{c.description}</p>}
                    <WalletNote claim={c} />
                  </div>
                  {c.receipt_url && (
                    <a href={c.receipt_url} target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1 text-xs text-brand-700 hover:underline sm:inline-flex">
                      <ImageIcon className="h-3.5 w-3.5" /> Receipt
                    </a>
                  )}
                  <span className="shrink-0 font-medium tabular-nums">{money(c.amount)}</span>
                  {c.status === 'pending' ? (
                    <span className="flex items-center gap-1">
                      <EditButton onClick={() => onEdit(c)} />
                      <Button size="sm" variant="ghost" className="text-red-600" aria-label="Reject" onClick={() => onDecide(c, 'reject')}>
                        <X className="h-4 w-4" />
                      </Button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>
                      {c.status === 'approved' && <RevertButton iconOnly onClick={() => onRevert(c)} />}
                    </span>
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
