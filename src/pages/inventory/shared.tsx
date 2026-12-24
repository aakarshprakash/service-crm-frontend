import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { api, type Envelope, type Paginated } from '@/lib/api';
import type { InventoryItem, Named } from '@/lib/types';
import { Badge, Button, SearchInput } from '@/components/ui';
import { label } from '@/lib/format';

export interface Supplier { id: number; name: string; contact: string | null; phone: string | null; email: string | null; gstin: string | null; is_active: boolean }

export interface ItemDetail {
  item: InventoryItem;
  branches: { branch_id: number; branch_name: string; quantity: number; avg_unit_cost: number | null }[];
  with_technicians: number;
  can_delete: boolean;
}

export interface TxRow { id: number; type: string; quantity: number; balance_after: number; unit_cost: number; invoice_ref: string | null; remarks: string | null; reference_type: string | null; created_at: string; item?: { code: string; name: string; unit_of_measure: string }; branch?: Named; supplier?: Named | null; creator?: Named | null }

export const MOVE_TONE: Record<string, 'green' | 'red' | 'blue' | 'amber' | 'slate'> = { stock_in: 'green', stock_out: 'red', transfer_in: 'blue', transfer_out: 'blue', adjustment: 'amber', return: 'slate', allocated: 'blue', allocation_return: 'blue' };

/** Every list an item change can show up in. */
export const STOCK_KEYS = [['inventory-items'], ['inventory-item'], ['inventory-stock'], ['inventory-tx'], ['technician-stock'], ['technician-moves']];

export function useItemDetail(id: string | number | null | undefined) {
  return useQuery({
    queryKey: ['inventory-item', String(id)],
    queryFn: () => api.get<Envelope<ItemDetail>>(`/inventory/items/${id}`).then((r) => r.data),
    enabled: !!id,
  });
}

export function TypeBadge({ type }: { type: InventoryItem['type'] }) {
  return <Badge tone={type === 'spare' ? 'blue' : type === 'consumable' ? 'violet' : 'amber'}>{label(type)}</Badge>;
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
      <ArrowLeft className="h-4 w-4" /> {children}
    </Link>
  );
}

/** One save bar at the bottom of every inventory form, always in reach. */
export function SaveBar({ back, saving, disabled, label: text, summary }: { back: string; saving: boolean; disabled?: boolean; label: string; summary?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lift backdrop-blur sm:bottom-4 sm:mx-0 sm:rounded-xl sm:border">
      <div className="min-w-0 text-sm text-slate-600">{summary}</div>
      <div className="flex items-center gap-2">
        <Button variant="ghost" onClick={() => navigate(back)}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={disabled}>
          {text}
        </Button>
      </div>
    </div>
  );
}

export function ItemPicker({ value, onChange, types }: { value: InventoryItem | null; onChange: (i: InventoryItem | null) => void; types?: 'stocked' }) {
  const [search, setSearch] = useState('');
  const q = useQuery({ queryKey: ['item-pick', search], queryFn: () => api.get<Paginated<InventoryItem>>('/inventory/items', { search, per_page: 8, active: 1 }), enabled: !value });
  // Common items aren't stock-tracked, so stock in / transfer / adjust can't take them.
  const rows = (q.data?.data ?? []).filter((i) => types !== 'stocked' || i.type !== 'common');
  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <span>
          {value.name} <span className="font-mono text-xs text-slate-500">{value.code}</span>
        </span>
        <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={() => onChange(null)}>
          Change
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <SearchInput value={search} onChange={setSearch} placeholder="Search item code or name" delay={200} />
      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
        {rows.map((i) => (
          <button type="button" key={i.id} onClick={() => onChange(i)} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-slate-50">
            <span>{i.name}</span>
            <span className="font-mono text-xs text-slate-500">{i.code}</span>
          </button>
        ))}
        {q.data && !rows.length && <p className="px-3 py-2 text-sm text-slate-500">No items</p>}
      </div>
    </div>
  );
}
