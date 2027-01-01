import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, PackagePlus, Pencil, Plus, SlidersHorizontal, Trash2, Undo2, UserPlus, Upload } from 'lucide-react';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation, useListQuery, useLookups, useStaffOptions } from '@/lib/hooks';
import { dateTime, label, money, qty } from '@/lib/format';
import type { InventoryItem, Named } from '@/lib/types';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, Field, FilterBar, Input, Modal, PageHeader, Pagination, SearchInput, Select, Tabs } from '@/components/ui';
import { Hint } from '@/components/tutorial';
import { ImportItemsDialog } from './ImportItemsDialog';
import { AddItemDialog } from './ItemFormPage';
import { MOVE_TONE, STOCK_KEYS, TypeBadge, type Supplier, type TxRow } from './shared';

type Tab = 'items' | 'stock' | 'technicians' | 'transactions' | 'suppliers';

export default function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'items';
  const { can } = useAuth();
  const manage = can('inventory.manage');
  const navigate = useNavigate();

  const tabs: { value: Tab; label: string }[] = [
    { value: 'items', label: 'Items' },
    { value: 'stock', label: 'Branch stock' },
    ...(manage ? ([{ value: 'technicians', label: 'Technician parts' }, { value: 'transactions', label: 'Movements' }, { value: 'suppliers', label: 'Suppliers' }] as const) : []),
  ];

  return (
    <>
      <PageHeader
        title="Inventory"
        description={<span className="block max-w-xl">Spares, consumables and common items (stock not counted) across branches. Stock goes down by itself when technicians use items on jobs.</span>}
        actions={
          manage && (
            <>
              <Hint text="Corrects a branch’s stock count after breakage, loss or a stock-take. A reason is required and kept in Movements and the audit trail.">
                <Button variant="secondary" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => navigate('/inventory/adjust')}>
                  Adjust
                </Button>
              </Hint>
              <Hint text="Moves stock from one branch to another. It comes off the first branch and is added to the second at the same time.">
                <Button variant="secondary" icon={<ArrowLeftRight className="h-4 w-4" />} onClick={() => navigate('/inventory/transfer')}>
                  Transfer
                </Button>
              </Hint>
              <Hint text="Records stock received from a supplier into a branch, with quantities and cost. You can add several items at once.">
                <Button icon={<PackagePlus className="h-4 w-4" />} onClick={() => navigate('/inventory/stock-in')}>
                  Stock in
                </Button>
              </Hint>
            </>
          )
        }
      />
      <Tabs className="mb-4" value={tab} onChange={(v) => setParams({ tab: v })} tabs={tabs} />
      {tab === 'items' && <Items manage={manage} />}
      {tab === 'stock' && <Stock />}
      {tab === 'technicians' && <TechnicianParts />}
      {tab === 'transactions' && <Transactions />}
      {tab === 'suppliers' && <Suppliers />}
    </>
  );
}

function Items({ manage }: { manage: boolean }) {
  const list = useListQuery<InventoryItem>('inventory-items', '/inventory/items');
  const navigate = useNavigate();
  const [importing, setImporting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<InventoryItem | null>(null);
  const del = useApiMutation((i: InventoryItem) => api.delete(`/inventory/items/${i.id}`), { invalidate: STOCK_KEYS, onSuccess: () => setDeleting(null) });
  const f = list.filters;
  const open = (i: InventoryItem) => navigate(`/inventory/items/${i.id}`);
  return (
    <Card padded={false}>
      <FilterBar>
        <SearchInput value={f.search ?? ''} onChange={(v) => list.setFilter('search', v)} placeholder="Code or name" className="sm:w-64" />
        <Select value={f.type ?? ''} onChange={(e) => list.setFilter('type', e.target.value)} className="sm:w-40" aria-label="Type">
          <option value="">All types</option>
          <option value="spare">Spares</option>
          <option value="consumable">Consumables</option>
          <option value="common">Common</option>
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" className="rounded border-slate-300 text-brand-700" checked={f.low_stock === '1'} onChange={(e) => list.setFilter('low_stock', e.target.checked ? '1' : '')} />
          Low stock only
        </label>
        {manage && (
          <div className="flex items-center gap-2 sm:ml-auto">
            <Hint text="Add or update many items at once from an Excel sheet — including common items whose stock isn’t counted.">
              <Button variant="secondary" size="sm" icon={<Upload className="h-4 w-4" />} onClick={() => setImporting(true)}>
                Bulk import
              </Button>
            </Hint>
            <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>
              New item
            </Button>
          </div>
        )}
      </FilterBar>
      <DataTable
        rows={list.data?.data}
        loading={list.isFetching}
        onRowClick={open}
        empty={<EmptyState title="No items" message="Add spares (counted in pieces), consumables (gas, wire, chemicals measured in kg / m / ltr), or common items whose stock isn’t counted." />}
        columns={[
          {
            key: 'name',
            header: 'Item',
            render: (i) => (
              <div className="min-w-0">
                <p className="font-medium text-slate-900">
                  {i.name}
                  {!i.is_active && <Badge className="ml-2">Inactive</Badge>}
                </p>
                <p className="font-mono text-xs text-slate-500">{i.code}</p>
              </div>
            ),
          },
          { key: 'type', header: 'Type', render: (i) => <TypeBadge type={i.type} /> },
          { key: 'cat', header: 'Category', hideOnMobile: true, render: (i) => i.category ?? <span className="text-slate-400">—</span> },
          { key: 'price', header: 'Price', render: (i) => <span className="whitespace-nowrap">{money(i.unit_price)} <span className="text-slate-500">/ {i.unit_of_measure}</span></span>, className: 'tabular-nums' },
          {
            key: 'stock',
            header: 'In stock',
            className: 'text-right tabular-nums',
            headerClassName: 'text-right',
            render: (i) => {
              if (i.type === 'common') return <span className="text-slate-400">Not counted</span>;
              const s = Number(i.stock_total ?? 0);
              return <span className={i.reorder_level > 0 && s <= i.reorder_level ? 'font-semibold text-red-700' : ''}>{qty(s)} {i.unit_of_measure}</span>;
            },
          },
          ...(manage
            ? [
                {
                  key: 'actions',
                  header: <span className="sr-only">Actions</span>,
                  className: 'w-px text-right',
                  render: (i: InventoryItem) => (
                    // Buttons inside a clickable row: keep their clicks to themselves.
                    <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`/inventory/items/${i.id}/edit`)}>
                        Edit
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Delete ${i.name}`} className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setDeleting(i)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
      <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
      <ImportItemsDialog open={importing} onClose={() => setImporting(false)} />
      <AddItemDialog open={adding} onClose={() => setAdding(false)} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && del.mutate(deleting)}
        loading={del.isPending}
        title={`Delete ${deleting?.name ?? 'item'}?`}
        confirmLabel="Delete item"
        message="Only an item that was never stocked, used, billed or quoted can be deleted. If it has history you’ll be told, and you can mark it inactive instead."
      />
    </Card>
  );
}

interface StockRow { id: number; branch_id: number; item_id: number; code: string; name: string; type: string; category: string | null; unit_of_measure: string; reorder_level: string; quantity_available: string; avg_unit_cost: number; stock_value: string; is_low: number; branch_name: string }

function Stock() {
  const list = useListQuery<StockRow>('inventory-stock', '/inventory/stock');
  const navigate = useNavigate();
  const { data: lookups } = useLookups();
  const f = list.filters;
  return (
    <Card padded={false}>
      <FilterBar>
        <SearchInput value={f.search ?? ''} onChange={(v) => list.setFilter('search', v)} placeholder="Code or name" className="sm:w-64" />
        <Select value={f.branch_id ?? ''} onChange={(e) => list.setFilter('branch_id', e.target.value)} className="sm:w-48" aria-label="Branch">
          <option value="">All branches</option>
          {lookups?.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
        <Select value={f.type ?? ''} onChange={(e) => list.setFilter('type', e.target.value)} className="sm:w-40" aria-label="Type">
          <option value="">All types</option>
          <option value="spare">Spares</option>
          <option value="consumable">Consumables</option>
          <option value="common">Common</option>
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" className="rounded border-slate-300 text-brand-700" checked={f.low_stock === '1'} onChange={(e) => list.setFilter('low_stock', e.target.checked ? '1' : '')} />
          Low stock only
        </label>
      </FilterBar>
      <DataTable
        rows={list.data?.data}
        loading={list.isFetching}
        rowClassName={(r) => (Number(r.is_low) ? 'bg-red-50/50' : undefined)}
        onRowClick={(r) => navigate(`/inventory/items/${r.item_id}`)}
        empty={<EmptyState title="No stock records" message="Record a stock-in to start tracking branch quantities." />}
        columns={[
          { key: 'item', header: 'Item', render: (r) => <div><p className="font-medium text-slate-900">{r.name}</p><p className="font-mono text-xs text-slate-500">{r.code}</p></div> },
          { key: 'branch', header: 'Branch', render: (r) => r.branch_name },
          { key: 'type', header: 'Type', hideOnMobile: true, render: (r) => label(r.type) },
          {
            key: 'qty',
            header: 'On hand',
            className: 'tabular-nums',
            render: (r) => (
              <span className="flex items-center gap-2">
                {qty(r.quantity_available)} {r.unit_of_measure}
                {Number(r.is_low) === 1 && <Badge tone="red">Reorder at {qty(r.reorder_level)}</Badge>}
              </span>
            ),
          },
          { key: 'cost', header: 'Avg cost', hideOnMobile: true, render: (r) => money(r.avg_unit_cost), className: 'text-right tabular-nums', headerClassName: 'text-right' },
          { key: 'value', header: 'Value', render: (r) => money(Number(r.stock_value)), className: 'text-right tabular-nums', headerClassName: 'text-right' },
        ]}
      />
      <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
    </Card>
  );
}

function Transactions() {
  const list = useListQuery<TxRow>('inventory-tx', '/inventory/transactions');
  const f = list.filters;
  const tone = MOVE_TONE;
  return (
    <Card padded={false}>
      <FilterBar>
        <Select value={f.type ?? ''} onChange={(e) => list.setFilter('type', e.target.value)} className="sm:w-44" aria-label="Movement type">
          <option value="">All movements</option>
          {Object.keys(tone).map((t) => (
            <option key={t} value={t}>
              {label(t)}
            </option>
          ))}
        </Select>
        <Input type="date" value={f.from ?? ''} onChange={(e) => list.setFilter('from', e.target.value)} className="sm:w-40" aria-label="From" />
        <Input type="date" value={f.to ?? ''} onChange={(e) => list.setFilter('to', e.target.value)} className="sm:w-40" aria-label="To" />
      </FilterBar>
      <DataTable
        rows={list.data?.data}
        loading={list.isFetching}
        columns={[
          { key: 'date', header: 'When', render: (t) => dateTime(t.created_at) },
          { key: 'item', header: 'Item', render: (t) => <span>{t.item?.name} <span className="font-mono text-xs text-slate-500">{t.item?.code}</span></span> },
          { key: 'branch', header: 'Branch', hideOnMobile: true, render: (t) => t.branch?.name },
          { key: 'type', header: 'Type', render: (t) => <Badge tone={tone[t.type] ?? 'slate'}>{label(t.type)}</Badge> },
          { key: 'qty', header: 'Qty', className: 'tabular-nums', render: (t) => <span className={t.quantity < 0 ? 'text-red-700' : 'text-emerald-700'}>{t.quantity > 0 ? '+' : ''}{qty(t.quantity)} {t.item?.unit_of_measure}</span> },
          { key: 'bal', header: 'Balance', hideOnMobile: true, className: 'tabular-nums', render: (t) => qty(t.balance_after) },
          { key: 'note', header: 'Details', hideOnMobile: true, render: (t) => <span className="text-xs text-slate-500">{[t.supplier?.name, t.invoice_ref, t.remarks, t.reference_type === 'job_visit' && 'Used on job'].filter(Boolean).join(', ') || '—'}</span> },
          { key: 'by', header: 'By', hideOnMobile: true, render: (t) => t.creator?.name ?? '—' },
        ]}
      />
      <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
    </Card>
  );
}

// ---- Parts allocated to technicians ----------------------------------------

export interface TechnicianStockRow { id: number; technician_id: number; item_id: number; branch_id: number; quantity: number; technician?: Named; branch?: Named; item?: InventoryItem }
interface TechnicianMove { id: number; type: string; quantity: number; balance_after: number; remarks: string | null; created_at: string; technician?: Named; branch?: Named | null; creator?: Named | null; item?: { code: string; name: string; unit_of_measure: string }; job?: { id: number; crm_call_id: string } | null }

const MOVE_LABEL: Record<string, string> = { allocated: 'Allocated', returned: 'Returned', used: 'Used on job', usage_undone: 'Taken off job' };

/** Who is holding which parts, and every allocation, use on a job and return. */
function TechnicianParts() {
  const stock = useListQuery<TechnicianStockRow>('technician-stock', '/inventory/technician-stock');
  const technicians = useStaffOptions('technician');
  const technicianId = stock.filters.technician_id;
  // The URL holds one list's filters and page, so the history keeps its own page.
  const [movesPage, setMovesPage] = useState(1);
  const moves = useQuery({
    queryKey: ['technician-moves', technicianId, movesPage],
    queryFn: () => api.get<Paginated<TechnicianMove>>('/inventory/technician-moves', { technician_id: technicianId, page: movesPage }),
  });
  const navigate = useNavigate();
  const [returning, setReturning] = useState<TechnicianStockRow | null>(null);
  const f = stock.filters;
  const setTechnician = (v: string) => {
    stock.setFilter('technician_id', v);
    setMovesPage(1);
  };
  return (
    <div className="space-y-4">
      <Card padded={false}>
        <FilterBar>
          <SearchInput value={f.search ?? ''} onChange={(v) => stock.setFilter('search', v)} placeholder="Code or name" className="sm:w-64" />
          <Select value={f.technician_id ?? ''} onChange={(e) => setTechnician(e.target.value)} className="sm:w-52" aria-label="Technician">
            <option value="">All technicians</option>
            {technicians.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Button className="sm:ml-auto" size="sm" icon={<UserPlus className="h-4 w-4" />} onClick={() => navigate('/inventory/allocate')}>
            Allocate parts
          </Button>
        </FilterBar>
        <DataTable
          rows={stock.data?.data}
          loading={stock.isFetching}
          empty={<EmptyState title="No parts with technicians" message="Allocate parts from a branch. They leave the branch’s stock and show in the technician’s app, ready to add to a job." />}
          columns={[
            { key: 'tech', header: 'Technician', render: (r) => <span className="font-medium text-slate-900">{r.technician?.name}</span> },
            { key: 'item', header: 'Item', render: (r) => <div><p>{r.item?.name}</p><p className="font-mono text-xs text-slate-500">{r.item?.code}</p></div> },
            { key: 'qty', header: 'With technician', className: 'tabular-nums', render: (r) => `${qty(r.quantity)} ${r.item?.unit_of_measure}` },
            { key: 'value', header: 'At selling price', hideOnMobile: true, className: 'text-right tabular-nums', headerClassName: 'text-right', render: (r) => money(Math.round(r.quantity * (r.item?.unit_price ?? 0))) },
            {
              key: 'return',
              header: '',
              className: 'w-24 text-right',
              render: (r) => (
                <Button variant="secondary" size="sm" icon={<Undo2 className="h-4 w-4" />} onClick={() => setReturning(r)}>
                  Return
                </Button>
              ),
            },
          ]}
        />
        <Pagination meta={stock.data?.meta} onPage={(p) => stock.setFilter('page', String(p))} />
      </Card>
      <Card padded={false} title="Allocation history">
        <DataTable
          rows={moves.data?.data}
          loading={moves.isFetching}
          empty={<EmptyState title="Nothing yet" />}
          columns={[
            { key: 'date', header: 'When', render: (m) => dateTime(m.created_at) },
            { key: 'tech', header: 'Technician', render: (m) => m.technician?.name },
            { key: 'item', header: 'Item', render: (m) => m.item?.name },
            { key: 'type', header: 'What', render: (m) => <Badge tone={m.type === 'used' ? 'red' : m.type === 'allocated' ? 'blue' : 'slate'}>{MOVE_LABEL[m.type] ?? label(m.type)}</Badge> },
            { key: 'qty', header: 'Qty', className: 'tabular-nums', render: (m) => <span className={m.quantity < 0 ? 'text-red-700' : 'text-emerald-700'}>{m.quantity > 0 ? '+' : ''}{qty(m.quantity)} {m.item?.unit_of_measure}</span> },
            { key: 'bal', header: 'Left', hideOnMobile: true, className: 'tabular-nums', render: (m) => qty(m.balance_after) },
            { key: 'job', header: 'Job', render: (m) => (m.job ? <Link className="text-brand-700 hover:underline" to={`/jobs/${m.job.id}`}>{m.job.crm_call_id}</Link> : '—') },
            { key: 'note', header: 'Details', hideOnMobile: true, render: (m) => <span className="text-xs text-slate-500">{[m.branch?.name, m.remarks, m.creator?.name].filter(Boolean).join(', ') || '—'}</span> },
          ]}
        />
        <Pagination meta={moves.data?.meta} onPage={setMovesPage} />
      </Card>
      {returning && <ReturnParts row={returning} onClose={() => setReturning(null)} />}
    </div>
  );
}

const TECHNICIAN_STOCK_KEYS = [['technician-stock'], ['technician-moves'], ['inventory-stock'], ['inventory-tx'], ['inventory-items'], ['inventory-item']];

export function ReturnParts({ row, onClose }: { row: TechnicianStockRow; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const [form, setForm] = useState({ branch_id: String(row.branch_id), quantity: String(row.quantity), remarks: '' });
  const m = useApiMutation(
    () => api.post('/inventory/technician-stock/return', { ...form, technician_id: row.technician_id, item_id: row.item_id, remarks: form.remarks || null }),
    { invalidate: TECHNICIAN_STOCK_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal open onClose={onClose} title={`Return ${row.item?.name ?? 'parts'}`} description={`${row.technician?.name} has ${qty(row.quantity)} ${row.item?.unit_of_measure}. What’s returned rejoins the branch’s stock.`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate(undefined)}>Return to branch</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="To branch" required error={e('branch_id')}>
            <Select value={form.branch_id} onChange={(ev) => setForm({ ...form, branch_id: ev.target.value })}>
              {lookups?.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Quantity (${row.item?.unit_of_measure})`} required error={e('quantity')}>
            <Input inputMode="decimal" value={form.quantity} onChange={(ev) => setForm({ ...form, quantity: ev.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
        </div>
        <Field label="Remarks" error={e('remarks')}>
          <Input value={form.remarks} onChange={(ev) => setForm({ ...form, remarks: ev.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function Suppliers() {
  const list = useListQuery<Supplier>('suppliers', '/suppliers');
  const navigate = useNavigate();
  const edit = (s: Supplier) => navigate(`/inventory/suppliers/${s.id}/edit`);
  return (
    <Card padded={false}>
      <FilterBar>
        <SearchInput value={list.filters.search ?? ''} onChange={(v) => list.setFilter('search', v)} className="sm:w-64" />
        <Button className="sm:ml-auto" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => navigate('/inventory/suppliers/new')}>
          Add supplier
        </Button>
      </FilterBar>
      <DataTable
        rows={list.data?.data}
        loading={list.isFetching}
        onRowClick={edit}
        empty={<EmptyState title="No suppliers" message="Add who you buy spares from, then pick them when you record a stock in." />}
        columns={[
          { key: 'name', header: 'Supplier', render: (s) => <span className="font-medium text-slate-900">{s.name}</span> },
          { key: 'contact', header: 'Contact', render: (s) => [s.contact, s.phone].filter(Boolean).join(', ') || '—' },
          { key: 'email', header: 'Email', hideOnMobile: true, render: (s) => s.email ?? '—' },
          { key: 'gstin', header: 'GSTIN', hideOnMobile: true, render: (s) => s.gstin ?? '—' },
          {
            key: 'edit',
            header: <span className="sr-only">Actions</span>,
            className: 'w-px text-right',
            render: (s) => (
              <div onClick={(e) => e.stopPropagation()}>
                <Button variant="ghost" size="sm" icon={<Pencil className="h-4 w-4" />} onClick={() => edit(s)}>
                  Edit
                </Button>
              </div>
            ),
          },
        ]}
      />
      <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
    </Card>
  );
}
