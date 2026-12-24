import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, ApiError, type Paginated } from '@/lib/api';
import { fieldError, useApiMutation, useLookups, useStaffOptions } from '@/lib/hooks';
import { money, toMinor } from '@/lib/format';
import type { InventoryItem } from '@/lib/types';
import { Button, Card, Field, Input, PageHeader, Select } from '@/components/ui';
import { BackLink, ItemPicker, SaveBar, STOCK_KEYS, useItemDetail, type Supplier } from './shared';

type Kind = 'in' | 'transfer' | 'adjust' | 'allocate';

const COPY: Record<Kind, { title: string; description: string; save: string; tab: string }> = {
  in: { title: 'Stock in', description: 'Record items received from a supplier. You can add several items in one go.', save: 'Receive stock', tab: 'stock' },
  transfer: { title: 'Transfer stock', description: 'Move stock from one branch to another. It comes off the first branch and is added to the second at the same time.', save: 'Transfer', tab: 'stock' },
  adjust: { title: 'Adjust stock', description: 'Correct a branch’s count after breakage, loss or a stock-take. The reason is kept in Movements and the audit trail.', save: 'Save adjustment', tab: 'transactions' },
  allocate: { title: 'Allocate parts to a technician', description: 'The parts leave the branch’s stock now and show in the technician’s app, ready to add to a job.', save: 'Allocate', tab: 'technicians' },
};

const decimal = (v: string) => v.replace(/[^\d.]/g, '');

/** Stock in, transfer, adjustment and allocation, each on its own page. Opened from an item, that item is already picked. */
export default function StockMovePage({ kind }: { kind: Kind }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const itemId = params.get('item');
  const preset = useItemDetail(itemId);
  const copy = COPY[kind];
  const back = itemId ? `/inventory/items/${itemId}` : `/inventory?tab=${copy.tab}`;
  const done = () => navigate(back, { replace: true });
  const start = preset.data?.item ?? null;

  return (
    <>
      <PageHeader back={<BackLink to={back}>{start ? start.name : 'Inventory'}</BackLink>} title={copy.title} description={copy.description} />
      {itemId && preset.isLoading ? null : kind === 'in' ? (
        <StockInForm start={start} back={back} onDone={done} save={copy.save} />
      ) : (
        <SingleItemForm kind={kind} start={start} back={back} onDone={done} save={copy.save} />
      )}
    </>
  );
}

interface FormProps { start: InventoryItem | null; back: string; onDone: () => void; save: string }

function StockInForm({ start, back, onDone, save }: FormProps) {
  const { data: lookups } = useLookups();
  const suppliers = useQuery({ queryKey: ['suppliers-all'], queryFn: () => api.get<Paginated<Supplier>>('/suppliers', { per_page: 50 }) });
  const [branch, setBranch] = useState('');
  const [supplier, setSupplier] = useState('');
  const [ref, setRef] = useState('');
  const [lines, setLines] = useState([{ key: 0, item: start, quantity: '', unit_cost: '' }]);
  const m = useApiMutation(
    () =>
      api.post('/inventory/stock-in', {
        branch_id: Number(branch || lookups?.branches[0]?.id),
        supplier_id: supplier || null,
        invoice_ref: ref || null,
        lines: lines.filter((l) => l.item).map((l) => ({ item_id: l.item!.id, quantity: l.quantity, unit_cost: toMinor(l.unit_cost) })),
      }),
    { invalidate: STOCK_KEYS, onSuccess: onDone },
  );
  const setLine = (key: number, patch: Partial<(typeof lines)[number]>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((a, l) => a + (parseFloat(l.quantity) || 0) * toMinor(l.unit_cost), 0);
  const err = m.error instanceof ApiError ? Object.values(m.error.errors)[0]?.[0] : undefined;
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    m.mutate(undefined);
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}
      <Card title="Received at">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Branch" required>
            <BranchSelect value={branch} onChange={setBranch} branches={lookups?.branches} />
          </Field>
          <Field label="Supplier" hint="Add suppliers on the Suppliers tab.">
            <Select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">Not recorded</option>
              {suppliers.data?.data.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Supplier bill no.">
            <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Optional" />
          </Field>
        </div>
      </Card>
      <Card title={`Items (${lines.filter((l) => l.item).length})`}>
        <div className="space-y-3">
          <div className="hidden gap-3 px-3 text-xs font-medium text-slate-500 sm:grid sm:grid-cols-[1fr_130px_150px_36px]">
            <span>Item</span>
            <span>Quantity</span>
            <span>Cost per unit (₹)</span>
          </div>
          {lines.map((l) => (
            <div key={l.key} className="grid items-start gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_130px_150px_36px]">
              <ItemPicker types="stocked" value={l.item} onChange={(item) => setLine(l.key, { item })} />
              <Input aria-label="Quantity" placeholder={l.item ? `Qty (${l.item.unit_of_measure})` : 'Qty'} inputMode="decimal" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: decimal(e.target.value) })} />
              <Input aria-label="Cost per unit" placeholder="0.00" inputMode="decimal" value={l.unit_cost} onChange={(e) => setLine(l.key, { unit_cost: decimal(e.target.value) })} />
              <Button variant="ghost" size="sm" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setLines([...lines, { key: Date.now(), item: null, quantity: '', unit_cost: '' }])}>
            Add another item
          </Button>
        </div>
      </Card>
      <SaveBar
        back={back}
        saving={m.isPending}
        disabled={!lines.some((l) => l.item && l.quantity)}
        label={save}
        summary={<>Purchase value <strong className="text-base tabular-nums text-slate-900">{money(Math.round(total))}</strong></>}
      />
    </form>
  );
}

function SingleItemForm({ kind, start, back, onDone, save }: FormProps & { kind: Exclude<Kind, 'in'> }) {
  const { data: lookups } = useLookups();
  const technicians = useStaffOptions('technician');
  const [item, setItem] = useState(start);
  const [f, setF] = useState({ branch_id: '', to_branch_id: '', technician_id: '', direction: '-1', quantity: '', note: '' });
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  // The first branch is the default, as on the other stock screens.
  useEffect(() => {
    if (!f.branch_id && lookups?.branches[0]) setF((x) => ({ ...x, branch_id: String(lookups.branches[0].id) }));
  }, [lookups, f.branch_id]);

  const m = useApiMutation(
    () => {
      const base = { item_id: item?.id, quantity: f.quantity };
      if (kind === 'transfer') return api.post('/inventory/transfer', { ...base, from_branch_id: f.branch_id, to_branch_id: f.to_branch_id, remarks: f.note || null });
      if (kind === 'allocate') return api.post('/inventory/technician-stock/allocate', { ...base, branch_id: f.branch_id, technician_id: f.technician_id, remarks: f.note || null });
      return api.post('/inventory/adjust', { item_id: item?.id, branch_id: f.branch_id, quantity: Number(f.direction) * (parseFloat(f.quantity) || 0), reason: f.note });
    },
    { invalidate: STOCK_KEYS, toastValidation: false, onSuccess: onDone },
  );
  const e = (n: string) => fieldError(m.error, n);
  const unit = item ? ` (${item.unit_of_measure})` : '';
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    m.mutate(undefined);
  };
  const ready = !!item && !!f.quantity && (kind !== 'allocate' || !!f.technician_id) && (kind !== 'transfer' || !!f.to_branch_id) && (kind !== 'adjust' || !!f.note.trim());

  return (
    <form onSubmit={submit}>
      <Card>
        <div className="max-w-2xl space-y-4">
          {kind === 'allocate' && (
            <Field label="Technician" required error={e('technician_id')}>
              <Select value={f.technician_id} onChange={(ev) => set({ technician_id: ev.target.value })}>
                <option value="">Select…</option>
                {technicians.data?.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Item" required error={e('item_id')}>
            <ItemPicker types="stocked" value={item} onChange={setItem} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={kind === 'transfer' ? 'From branch' : kind === 'allocate' ? 'From branch' : 'Branch'} required error={e(kind === 'transfer' ? 'from_branch_id' : 'branch_id')}>
              <BranchSelect value={f.branch_id} onChange={(v) => set({ branch_id: v })} branches={lookups?.branches} />
            </Field>
            {kind === 'transfer' && (
              <Field label="To branch" required error={e('to_branch_id')}>
                <BranchSelect value={f.to_branch_id} onChange={(v) => set({ to_branch_id: v })} branches={lookups?.branches.filter((b) => String(b.id) !== f.branch_id)} placeholder />
              </Field>
            )}
            {kind === 'adjust' && (
              <Field label="Change" required>
                <Select value={f.direction} onChange={(ev) => set({ direction: ev.target.value })}>
                  <option value="-1">Reduce the count</option>
                  <option value="1">Increase the count</option>
                </Select>
              </Field>
            )}
            <Field label={`Quantity${unit}`} required error={e('quantity')}>
              <Input inputMode="decimal" value={f.quantity} onChange={(ev) => set({ quantity: decimal(ev.target.value) })} placeholder="0" />
            </Field>
          </div>
          <Field label={kind === 'adjust' ? 'Reason' : 'Remarks'} required={kind === 'adjust'} error={e(kind === 'adjust' ? 'reason' : 'remarks')}>
            <Input value={f.note} onChange={(ev) => set({ note: ev.target.value })} placeholder={kind === 'adjust' ? 'e.g. Damaged in transit, physical count' : 'Optional'} />
          </Field>
        </div>
      </Card>
      <SaveBar back={back} saving={m.isPending} disabled={!ready} label={save} />
    </form>
  );
}

function BranchSelect({ value, onChange, branches, placeholder }: { value: string; onChange: (v: string) => void; branches?: { id: number; name: string }[]; placeholder?: boolean }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      {placeholder && <option value="">Select…</option>}
      {branches?.map((b) => (
        <option key={b.id} value={b.id}>{b.name}</option>
      ))}
    </Select>
  );
}
