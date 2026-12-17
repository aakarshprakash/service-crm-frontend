import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Plus, Receipt, Trash2, Undo2, Wallet } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import { date, money, toMajor, toMinor, today } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { WalletBalance, WalletDay, WalletRow } from '@/lib/types';
import { Avatar, Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { MethodLabel } from '@/components/domain';
import { PAY_METHODS } from './PayTechnicianDialog';

/** Wallet money moves the office drawer or the bank, and shows with the technician's day. */
export const WALLET_KEYS = [['wallet'], ['cash-overview'], ['cash-summary'], ['cash-close'], ['books'], ['office-day-close']];

interface Named {
  id: number;
  name: string;
}
type EntryType = 'topup' | 'return';

/** Each technician with the wallet the office keeps for them (null: they never had one). */
export interface WalletHolder {
  technician: Named & { branch: string | null };
  wallet?: WalletBalance | null;
}

/** Put money in a technician's wallet, or record what they gave back. Their cash close doesn't change either way. */
export function WalletEntryDialog({ type, technician, available, onClose }: { type: EntryType; technician?: Named; available?: number; onClose: () => void }) {
  const { data: techs } = useStaffOptions('technician');
  const adding = type === 'topup';
  const [form, setForm] = useState({
    technician_id: technician ? String(technician.id) : '',
    amount: !adding && available ? toMajor(available) : '',
    entry_date: today(),
    method: 'cash',
    reference_no: '',
    note: '',
  });
  const set = (k: keyof typeof form, v: string) => setForm((s) => ({ ...s, [k]: v }));
  const m = useApiMutation(
    () =>
      api.post('/accounts/wallet', {
        technician_id: Number(form.technician_id) || null,
        type,
        amount: toMinor(form.amount),
        entry_date: form.entry_date,
        method: form.method,
        reference_no: form.method === 'cash' ? null : form.reference_no.trim() || null,
        note: form.note.trim() || null,
      }),
    { invalidate: WALLET_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const name = technician?.name ?? techs?.find((t) => String(t.id) === form.technician_id)?.name;

  return (
    <Modal
      open
      onClose={onClose}
      title={adding ? (name ? `Add money to ${name}’s wallet` : 'Add wallet money') : `Return from ${name}’s wallet`}
      description={
        adding
          ? 'Only for job expenses. Their expenses are paid from it first, and it is not part of the cash they hand over.'
          : `${money(available ?? 0)} is free to give back.`
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!form.technician_id || !form.amount} onClick={() => m.mutate(undefined)}>
            {adding ? 'Add' : 'Return'} {form.amount ? money(toMinor(form.amount)) : 'money'}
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
        <Field label="Date" required error={e('entry_date')}>
          <Input type="date" value={form.entry_date} max={today()} onChange={(ev) => set('entry_date', ev.target.value)} />
        </Field>
        <Field label={adding ? 'Given by' : 'Returned by'} required error={e('method')} className={form.method === 'cash' ? 'sm:col-span-2' : undefined}>
          <Select value={form.method} onChange={(ev) => set('method', ev.target.value)}>
            {PAY_METHODS.map(([v, l]) => (
              <option key={v} value={v}>
                {v === 'cash' && !adding ? 'Cash to the office' : l}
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
          <Textarea rows={2} value={form.note} maxLength={300} placeholder={adding ? 'For example, petrol and parking this week' : undefined} onChange={(ev) => set('note', ev.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** Every technician's wallet: what is in it and what is free, with the ones in use first. */
export function WalletsTab({ rows, loading }: { rows: WalletHolder[] | undefined; loading: boolean }) {
  const { can } = useAuth();
  const manages = can('expenses.manage');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Named | null>(null);
  const holders = (rows ?? []).filter((r): r is WalletHolder & { wallet: WalletBalance } => !!r.wallet).sort((a, b) => b.wallet.balance - a.wallet.balance);
  const total = holders.reduce((n, r) => n + r.wallet.balance, 0);

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="max-w-xl">
          <p className="text-sm text-slate-600">
            In wallets now <strong className="ml-1 text-lg tabular-nums text-navy-900">{money(total)}</strong>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Money given only for job expenses. Approved expenses are paid from it first. It is not part of the cash handed over each day.</p>
        </div>
        {manages && (
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
            Add wallet money
          </Button>
        )}
      </div>
      {loading ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : !holders.length ? (
        <EmptyState icon={<Wallet className="h-6 w-6 text-violet-600" />} title="No wallets yet" message="Give a technician money for petrol, parking or parts. Their expenses then come out of it, not out of what they collect." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {holders.map(({ technician: t, wallet: w }) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setOpen(t)}
                aria-label={`Open ${t.name}’s wallet`}
                className="flex w-full items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <Avatar name={t.name} className="h-9 w-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{t.name}</span>
                  <span className={cn('block truncate text-xs', w.held ? 'text-amber-800' : 'text-slate-500')}>
                    {w.held ? `${money(w.held)} in expenses waiting for approval, ${money(w.available)} free` : w.balance ? 'All free to spend' : 'Empty'}
                  </span>
                </span>
                <span className={cn('text-base font-semibold tabular-nums', w.balance ? 'text-navy-900' : 'text-slate-400')}>{money(w.balance)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && <WalletEntryDialog type="topup" onClose={() => setAdding(false)} />}
      {open && <WalletDialog technician={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

const ROW_STYLE = {
  topup: { label: 'Added by the office', icon: <ArrowDownLeft className="h-4 w-4" />, tone: 'bg-emerald-50 text-emerald-700' },
  return: { label: 'Given back', icon: <ArrowUpRight className="h-4 w-4" />, tone: 'bg-slate-100 text-slate-600' },
  expense: { label: 'Expense', icon: <Receipt className="h-4 w-4" />, tone: 'bg-amber-50 text-amber-800' },
} as const;

type Statement = { technician: Named; wallet: WalletBalance; entries: (WalletRow & { balance: number })[] };
/** A statement row keyed for the table: entries and expenses are numbered apart, so their ids can clash. */
type Line = Omit<WalletRow, 'id'> & { id: string; entryId: number; balance: number };

/** One wallet: its balance, every entry, and the office's actions on it. */
export function WalletDialog({ technician, onClose }: { technician: Named; onClose: () => void }) {
  const { can } = useAuth();
  const manages = can('expenses.manage');
  const q = useQuery({ queryKey: ['wallet', technician.id], queryFn: () => api.get<Envelope<Statement>>('/accounts/wallet', { technician_id: technician.id }).then((r) => r.data) });
  const [entering, setEntering] = useState<EntryType | null>(null);
  const [removing, setRemoving] = useState<WalletRow | null>(null);
  const w = q.data?.wallet;

  return (
    <>
      {entering && <WalletEntryDialog type={entering} technician={technician} available={w?.available} onClose={() => setEntering(null)} />}
      {removing && <RemoveEntryDialog entry={removing} name={technician.name} onClose={() => setRemoving(null)} />}
      <Modal open={!entering && !removing} onClose={onClose} size="xl" title={`${technician.name}’s wallet`} description="Money from the office for job expenses, and the expenses paid from it.">
        {w && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-4 py-3">
            <div>
              <p className="text-xl font-bold tabular-nums text-navy-900">{money(w.balance)}</p>
              <p className={cn('text-xs', w.held ? 'text-amber-800' : 'text-slate-500')}>{w.held ? `${money(w.held)} held for expenses waiting for approval, ${money(w.available)} free` : 'In the wallet now'}</p>
            </div>
            {manages && (
              <div className="flex gap-2">
                {w.available > 0 && (
                  <Button variant="secondary" size="sm" icon={<Undo2 className="h-4 w-4" />} onClick={() => setEntering('return')}>
                    Record a return
                  </Button>
                )}
                <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEntering('topup')}>
                  Add money
                </Button>
              </div>
            )}
          </div>
        )}
        <DataTable
          rows={q.data?.entries.map((r): Line => ({ ...r, entryId: r.id, id: r.key }))}
          loading={q.isLoading}
          empty={<EmptyState title="Nothing in this wallet yet" message="Add money to start it." />}
          columns={[
            {
              key: 'what',
              header: 'Entry',
              render: (r) => (
                <span className="flex items-center gap-3">
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', ROW_STYLE[r.type].tone)} aria-hidden>
                    {ROW_STYLE[r.type].icon}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 text-slate-900">
                      {r.category ?? ROW_STYLE[r.type].label}
                      {r.status === 'pending' && <Badge tone="amber">Waiting for approval</Badge>}
                    </span>
                    <RowDetail row={r} />
                  </span>
                </span>
              ),
            },
            {
              key: 'amt',
              header: 'Amount',
              className: 'whitespace-nowrap text-right tabular-nums',
              headerClassName: 'text-right',
              render: (r) => (
                <span className={cn('font-medium', r.status === 'pending' ? 'text-amber-800' : r.type === 'topup' ? 'text-emerald-700' : 'text-slate-900')}>
                  {r.type === 'topup' ? '+ ' : '− '}
                  {money(r.amount)}
                </span>
              ),
            },
            { key: 'bal', header: 'Balance', className: 'whitespace-nowrap text-right tabular-nums text-slate-600', headerClassName: 'text-right', render: (r) => money(r.balance) },
            ...(manages
              ? [
                  {
                    key: 'act',
                    header: '',
                    className: 'w-10 text-right',
                    render: (r: Line) =>
                      r.type !== 'expense' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          title="Remove, if it was entered by mistake"
                          aria-label={`Remove the ${money(r.amount)} entry`}
                          onClick={() => setRemoving({ ...r, id: r.entryId })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ),
                  },
                ]
              : []),
          ]}
        />
      </Modal>
    </>
  );
}

function RowDetail({ row: r }: { row: Omit<WalletRow, 'id'> }) {
  const bill = r.claim_amount !== null && r.claim_amount !== r.amount ? `part of a ${money(r.claim_amount)} bill` : null;
  return (
    <span className="flex flex-wrap gap-x-3 text-xs text-slate-500">
      <span>{date(r.date)}</span>
      {r.method && <MethodLabel method={r.method} />}
      {[r.reference_no, r.call_id, bill, r.note, r.by && `by ${r.by}`].filter(Boolean).map((x) => (
        <span key={x}>{x}</span>
      ))}
    </span>
  );
}

function RemoveEntryDialog({ entry, name, onClose }: { entry: WalletRow; name: string; onClose: () => void }) {
  const m = useApiMutation(() => api.delete(`/accounts/wallet/${entry.id}`), { invalidate: WALLET_KEYS, onSuccess: onClose });
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={() => m.mutate(undefined)}
      loading={m.isPending}
      title="Remove wallet entry"
      confirmLabel="Remove entry"
      message={`Remove the ${money(entry.amount)} ${entry.type === 'topup' ? 'added to' : 'returned from'} ${name}’s wallet on ${date(entry.date)}? Use this only if it was entered by mistake.`}
    />
  );
}

/**
 * The wallet beside a day's cash, for information. It is drawn apart from the cash slip and says so, because none of
 * it is added to or taken off what they hand over.
 */
export function WalletDayCard({ wallet: w, className }: { wallet?: WalletDay | null; className?: string }) {
  // A day before the wallet existed, or after it was emptied, has nothing to show.
  if (!w || !(w.rows.length || w.opening || w.closing || w.held)) return null;
  const line = (label: string, amount: number, sign = '') => (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-slate-600">{label}</dt>
      <dd className="shrink-0 tabular-nums text-slate-900">
        {sign}
        {money(amount)}
      </dd>
    </div>
  );
  return (
    <section aria-label="Office wallet" className={cn('rounded-2xl border border-violet-200 bg-violet-50/50 px-5 py-4 text-sm', className)}>
      <h3 className="flex items-center gap-2 font-semibold text-violet-900">
        <Wallet className="h-4 w-4" aria-hidden /> Office wallet
      </h3>
      <p className="mt-0.5 text-xs text-slate-600">For information. Not part of the cash handed over.</p>
      <dl className="mt-3 space-y-1.5">
        {line('At the start of the day', w.opening)}
        {!!w.added && line('Added by the office', w.added, '+ ')}
        {!!w.spent && line('Expenses paid from it', w.spent, '− ')}
        {!!w.returned && line('Given back', w.returned, '− ')}
        <div className="flex items-baseline justify-between gap-4 border-t border-violet-200 pt-1.5 font-semibold text-violet-900">
          <dt>Left in the wallet</dt>
          <dd className="tabular-nums">{money(w.closing)}</dd>
        </div>
        {!!w.held && (
          <div className="flex items-baseline justify-between gap-4 text-xs text-amber-800">
            <dt>Of this, held for expenses waiting for approval</dt>
            <dd className="tabular-nums">{money(w.held)}</dd>
          </div>
        )}
      </dl>
      {w.rows.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-violet-200 pt-3">
          {w.rows.map((r) => (
            <li key={r.key} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0">
                <span className="block text-slate-900">
                  {r.category ?? ROW_STYLE[r.type].label}
                  {r.status === 'pending' && <span className="ml-2 text-xs font-medium text-amber-800">waiting for approval</span>}
                </span>
                <RowDetail row={r} />
              </span>
              <span className={cn('shrink-0 tabular-nums', r.status === 'pending' ? 'text-amber-800' : r.type === 'topup' ? 'text-emerald-700' : 'text-slate-900')}>
                {r.type === 'topup' ? '+ ' : '− '}
                {money(r.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
