import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Boxes, PackagePlus, Pencil, SlidersHorizontal, Trash2, Undo2, UserPlus } from 'lucide-react';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useApiMutation } from '@/lib/hooks';
import { dateTime, label, money, qty } from '@/lib/format';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, PageHeader, Pagination, QueryState } from '@/components/ui';
import { ReturnParts, type TechnicianStockRow } from './InventoryPage';
import { BackLink, MOVE_TONE, STOCK_KEYS, TypeBadge, useItemDetail, type ItemDetail, type TxRow } from './shared';

type BranchRow = ItemDetail['branches'][number] & { id: number };

/** One item: what it is, where its stock is, and every movement — with Edit and Delete at the top. */
export default function ItemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const manage = can('inventory.manage');
  const q = useItemDetail(id);
  const [deleting, setDeleting] = useState(false);
  const del = useApiMutation(() => api.delete(`/inventory/items/${id}`), {
    invalidate: STOCK_KEYS,
    onSuccess: () => navigate('/inventory', { replace: true }),
  });

  const d = q.data;
  const item = d?.item;
  const tracked = item?.type !== 'common';
  const inBranches = d?.branches.reduce((s, b) => s + b.quantity, 0) ?? 0;
  const low = !!item && tracked && item.reorder_level > 0 && d!.branches.some((b) => b.quantity <= item.reorder_level);

  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {item && d && (
        <>
          <PageHeader
            back={<BackLink to="/inventory">Inventory</BackLink>}
            title={
              <span className="flex flex-wrap items-center gap-3">
                {item.name}
                <TypeBadge type={item.type} />
                {!item.is_active && <Badge>Inactive</Badge>}
              </span>
            }
            description={<span className="font-mono">{item.code}</span>}
            actions={
              manage && (
                <>
                  <Button variant="secondary" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(true)}>
                    Delete
                  </Button>
                  <Button variant={tracked ? 'secondary' : 'primary'} icon={<Pencil className="h-4 w-4" />} onClick={() => navigate(`/inventory/items/${item.id}/edit`)}>
                    Edit item
                  </Button>
                  {tracked && (
                    <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => navigate(`/inventory/allocate?item=${item.id}`)}>
                      Allocate to technician
                    </Button>
                  )}
                </>
              )
            }
          />

          <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 lg:grid-cols-5">
            <Fact label="Selling price" value={`${money(item.unit_price)} / ${item.unit_of_measure}`} hint="Including GST" />
            <Fact label="GST" value={item.gst_rate != null ? `${Number(item.gst_rate)}%` : 'Company default'} hint={item.hsn_code ? `HSN ${item.hsn_code}` : 'No HSN code'} />
            <Fact label="Category" value={item.category ?? '—'} />
            <Fact
              label="In branches"
              value={tracked ? <span className={low ? 'text-red-700' : undefined}>{qty(inBranches)} {item.unit_of_measure}</span> : 'Not counted'}
              hint={tracked ? (item.reorder_level > 0 ? `Reorder at ${qty(item.reorder_level)}` : 'No reorder level') : 'Common item'}
            />
            <Fact label="With technicians" value={tracked ? `${qty(d.with_technicians)} ${item.unit_of_measure}` : '—'} />
          </dl>

          {tracked && (
            <Card
              padded={false}
              title="Stock by branch"
              className="mb-6"
              actions={
                manage && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => navigate(`/inventory/adjust?item=${item.id}`)}>Adjust</Button>
                    <Button variant="secondary" size="sm" icon={<ArrowLeftRight className="h-4 w-4" />} onClick={() => navigate(`/inventory/transfer?item=${item.id}`)}>Transfer</Button>
                    <Button variant="secondary" size="sm" icon={<PackagePlus className="h-4 w-4" />} onClick={() => navigate(`/inventory/stock-in?item=${item.id}`)}>Stock in</Button>
                  </div>
                )
              }
            >
              <DataTable
                rows={d.branches.map((b): BranchRow => ({ ...b, id: b.branch_id }))}
                empty={<EmptyState icon={<Boxes className="h-6 w-6" />} title="No stock yet" message="Use Stock in to record what you received from a supplier." />}
                columns={[
                  { key: 'branch', header: 'Branch', render: (b) => <span className="font-medium text-slate-900">{b.branch_name}</span> },
                  {
                    key: 'qty',
                    header: 'On hand',
                    className: 'tabular-nums',
                    render: (b) => (
                      <span className="flex items-center gap-2">
                        {qty(b.quantity)} {item.unit_of_measure}
                        {item.reorder_level > 0 && b.quantity <= item.reorder_level && <Badge tone="red">Low</Badge>}
                      </span>
                    ),
                  },
                  ...(manage
                    ? [
                        { key: 'cost', header: 'Avg cost', className: 'text-right tabular-nums', headerClassName: 'text-right', render: (b: BranchRow) => money(b.avg_unit_cost ?? 0) },
                        { key: 'value', header: 'Value', className: 'text-right tabular-nums', headerClassName: 'text-right', render: (b: BranchRow) => money(Math.round(b.quantity * (b.avg_unit_cost ?? 0))) },
                      ]
                    : []),
                ]}
              />
            </Card>
          )}

          {manage && tracked && <WithTechnicians itemId={item.id} unit={item.unit_of_measure} />}

          {manage && tracked && <Movements itemId={item.id} unit={item.unit_of_measure} />}

          <ConfirmDialog
            open={deleting}
            onClose={() => setDeleting(false)}
            onConfirm={() => (d.can_delete ? del.mutate(undefined) : navigate(`/inventory/items/${item.id}/edit`))}
            loading={del.isPending}
            tone={d.can_delete ? 'danger' : 'primary'}
            title={d.can_delete ? `Delete ${item.name}?` : `${item.name} can’t be deleted`}
            confirmLabel={d.can_delete ? 'Delete item' : 'Edit item'}
            message={
              d.can_delete
                ? 'It has never been stocked, used or billed, so it will be removed for good.'
                : 'This item already has stock movements, bills or estimates, so it can’t be deleted. Edit it and untick Active instead — it then stops showing on new jobs and bills.'
            }
          />
        </>
      )}
    </QueryState>
  );
}

function Fact({ label: name, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="text-xs text-slate-500">{name}</dt>
      <dd className="mt-1 truncate text-base font-semibold tabular-nums text-slate-900">{value}</dd>
      {hint && <dd className="mt-0.5 truncate text-xs text-slate-500">{hint}</dd>}
    </div>
  );
}

/** Who holds this item now, with Return to take some back. */
function WithTechnicians({ itemId, unit }: { itemId: number; unit: string }) {
  const [returning, setReturning] = useState<TechnicianStockRow | null>(null);
  const q = useQuery({
    queryKey: ['technician-stock', 'item', itemId],
    queryFn: () => api.get<Paginated<TechnicianStockRow>>('/inventory/technician-stock', { item_id: itemId, per_page: 100 }),
  });
  return (
    <Card
      padded={false}
      title="With technicians"
      className="mb-6"
    >
      <DataTable
        rows={q.data?.data}
        loading={q.isFetching}
        empty={<EmptyState title="No technician has this item" message="Allocate it from a branch. It leaves the branch’s stock and shows in the technician’s app, ready to add to a job." />}
        columns={[
          { key: 'tech', header: 'Technician', render: (r) => <span className="font-medium text-slate-900">{r.technician?.name}</span> },
          { key: 'qty', header: 'Holding', className: 'tabular-nums', render: (r) => `${qty(r.quantity)} ${unit}` },
          { key: 'branch', header: 'Taken from', hideOnMobile: true, render: (r) => r.branch?.name ?? '—' },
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
      {returning && <ReturnParts row={returning} onClose={() => setReturning(null)} />}
    </Card>
  );
}

function Movements({ itemId, unit }: { itemId: number; unit: string }) {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['inventory-tx', 'item', itemId, page],
    queryFn: () => api.get<Paginated<TxRow>>('/inventory/transactions', { item_id: itemId, page, per_page: 15 }),
  });
  return (
    <Card padded={false} title="Movements">
      <DataTable
        rows={q.data?.data}
        loading={q.isFetching}
        empty={<EmptyState title="No movements yet" message="Stock in, transfers, adjustments and use on jobs show here." />}
        columns={[
          { key: 'date', header: 'When', render: (t) => dateTime(t.created_at) },
          { key: 'branch', header: 'Branch', render: (t) => t.branch?.name },
          { key: 'type', header: 'Type', render: (t) => <Badge tone={MOVE_TONE[t.type] ?? 'slate'}>{label(t.type)}</Badge> },
          { key: 'qty', header: 'Qty', className: 'tabular-nums', render: (t) => <span className={t.quantity < 0 ? 'text-red-700' : 'text-emerald-700'}>{t.quantity > 0 ? '+' : ''}{qty(t.quantity)} {unit}</span> },
          { key: 'bal', header: 'Balance', hideOnMobile: true, className: 'tabular-nums', render: (t) => qty(t.balance_after) },
          { key: 'note', header: 'Details', hideOnMobile: true, render: (t) => <span className="text-xs text-slate-500">{[t.supplier?.name, t.invoice_ref, t.remarks, t.reference_type === 'job_visit' && 'Used on job'].filter(Boolean).join(', ') || '—'}</span> },
          { key: 'by', header: 'By', hideOnMobile: true, render: (t) => t.creator?.name ?? '—' },
        ]}
      />
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </Card>
  );
}
