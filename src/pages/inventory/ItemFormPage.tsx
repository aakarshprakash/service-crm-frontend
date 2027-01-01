import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { toMajor, toMinor } from '@/lib/format';
import type { InventoryItem } from '@/lib/types';
import { Button, Card, Checkbox, Field, Input, Modal, PageHeader, QueryState, Select } from '@/components/ui';
import { BackLink, SaveBar, STOCK_KEYS, useItemDetail } from './shared';

const UNITS = ['nos', 'kg', 'gram', 'ltr', 'ml', 'metre'];
const GST_RATES = [0, 5, 12, 18, 28];

/** Add an item, or change one, on its own page. */
export default function ItemFormPage() {
  const { id } = useParams();
  const q = useItemDetail(id);
  if (!id) return <ItemForm item={null} />;
  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {q.data && <ItemForm item={q.data.item} />}
    </QueryState>
  );
}

/** The item form's state and save. `onSaved` gets the saved item. */
function useItemForm(item: InventoryItem | null, onSaved: (saved: InventoryItem) => void) {
  const cats = useQuery({ queryKey: ['inv-categories'], queryFn: () => api.get<Envelope<string[]>>('/inventory/categories').then((r) => r.data) });
  const [form, setForm] = useState({
    code: item?.code ?? '',
    name: item?.name ?? '',
    type: item?.type ?? 'spare',
    category: item?.category ?? '',
    unit_of_measure: item?.unit_of_measure ?? 'nos',
    unit_price: toMajor(item?.unit_price),
    reorder_level: item ? String(item.reorder_level) : '',
    hsn_code: item?.hsn_code ?? '',
    gst_rate: item?.gst_rate != null ? String(Number(item.gst_rate)) : '',
    is_active: item?.is_active ?? true,
  });
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const m = useApiMutation(
    () => {
      const body = {
        ...form, unit_price: toMinor(form.unit_price), reorder_level: form.reorder_level || 0, category: form.category || null,
        hsn_code: form.hsn_code || null, gst_rate: form.gst_rate === '' ? null : Number(form.gst_rate),
      };
      return item ? api.patch<Envelope<InventoryItem>>(`/inventory/items/${item.id}`, body) : api.post<Envelope<InventoryItem>>('/inventory/items', body);
    },
    { invalidate: [...STOCK_KEYS, ['inv-categories']], toastValidation: false, onSuccess: (r) => onSaved(r.data) },
  );
  const e = (n: string) => fieldError(m.error, n);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    m.mutate(undefined);
  };
  return { form, set, m, e, submit, categories: cats.data ?? [] };
}

type ItemFormState = ReturnType<typeof useItemForm>;

function WhatItIs({ f, autoFocus }: { f: ItemFormState; autoFocus: boolean }) {
  const { form, set, e } = f;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Code" required error={e('code')} hint="Short unique code, e.g. CAP-35.">
        <Input value={form.code} onChange={(ev) => set({ code: ev.target.value.toUpperCase() })} autoFocus={autoFocus} />
      </Field>
      <Field label="Name" required error={e('name')} className="lg:col-span-2">
        <Input value={form.name} onChange={(ev) => set({ name: ev.target.value })} />
      </Field>
      <Field label="Type" required error={e('type')} hint={form.type === 'common' ? 'Not counted in stock. Stock in, Transfer and Adjust don’t apply.' : undefined}>
        <Select value={form.type} onChange={(ev) => set({ type: ev.target.value as InventoryItem['type'], unit_of_measure: ev.target.value === 'spare' ? 'nos' : form.unit_of_measure })}>
          <option value="spare">Spare (counted in pieces)</option>
          <option value="consumable">Consumable (gas, wire, chemicals…)</option>
          <option value="common">Common (stock not counted)</option>
        </Select>
      </Field>
      <Field label="Unit" required error={e('unit_of_measure')}>
        <Select value={form.unit_of_measure} onChange={(ev) => set({ unit_of_measure: ev.target.value })}>
          {UNITS.map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </Select>
      </Field>
      <Field label="Category" error={e('category')}>
        <Input list="inv-cats" value={form.category} onChange={(ev) => set({ category: ev.target.value })} placeholder="e.g. AC Parts" />
        <datalist id="inv-cats">{f.categories.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
    </div>
  );
}

function PriceAndGst({ f, withReorder }: { f: ItemFormState; withReorder: boolean }) {
  const { form, set, e } = f;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label={`Selling price per ${form.unit_of_measure}`} required error={e('unit_price')} hint="Including GST.">
        <Input inputMode="decimal" value={form.unit_price} onChange={(ev) => set({ unit_price: ev.target.value.replace(/[^\d.]/g, '') })} placeholder="0.00" />
      </Field>
      <Field label="HSN code" error={e('hsn_code')} hint="Printed on GST invoices (4–8 digits).">
        <Input inputMode="numeric" value={form.hsn_code} onChange={(ev) => set({ hsn_code: ev.target.value.replace(/\D/g, '') })} maxLength={8} placeholder="e.g. 8415" />
      </Field>
      <Field label="GST rate" error={e('gst_rate')}>
        <Select value={form.gst_rate} onChange={(ev) => set({ gst_rate: ev.target.value })}>
          <option value="">Company default for parts</option>
          {GST_RATES.map((r) => (
            <option key={r} value={String(r)}>{r}%</option>
          ))}
        </Select>
      </Field>
      {withReorder && <ReorderField f={f} />}
    </div>
  );
}

function ReorderField({ f }: { f: ItemFormState }) {
  if (f.form.type === 'common') return null;
  return (
    <Field label="Reorder level" error={f.e('reorder_level')} hint="Shown as low stock when a branch falls to this.">
      <Input inputMode="decimal" value={f.form.reorder_level} onChange={(ev) => f.set({ reorder_level: ev.target.value.replace(/[^\d.]/g, '') })} placeholder="0" />
    </Field>
  );
}

const DESCRIPTION = 'A spare or consumable is counted in stock. A common item (like an installation charge) is not counted, and can be used on any job.';

/** Quick add from the inventory list: a pop-up with the same fields, new items start active. */
export function AddItemDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <AddItemModal onClose={onClose} />;
}

function AddItemModal({ onClose }: { onClose: () => void }) {
  const f = useItemForm(null, onClose);
  return (
    <Modal
      open
      onClose={onClose}
      size="2xl"
      title="Add an item"
      description={DESCRIPTION}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="add-item-form" loading={f.m.isPending}>Add item</Button>
        </>
      }
    >
      <form id="add-item-form" onSubmit={f.submit} className="space-y-6">
        <WhatItIs f={f} autoFocus />
        <div className="border-t border-slate-100 pt-5">
          <PriceAndGst f={f} withReorder />
        </div>
      </form>
    </Modal>
  );
}

function ItemForm({ item }: { item: InventoryItem | null }) {
  const navigate = useNavigate();
  const f = useItemForm(item, (saved) => navigate(`/inventory/items/${saved.id}`, { replace: true }));
  const back = item ? `/inventory/items/${item.id}` : '/inventory';

  return (
    <form onSubmit={f.submit}>
      <PageHeader back={<BackLink to={back}>{item ? item.name : 'Inventory'}</BackLink>} title={item ? `Edit ${item.name}` : 'New item'} description={DESCRIPTION} />
      <div className="space-y-6">
        <Card title="What it is">
          <WhatItIs f={f} autoFocus={!item} />
        </Card>
        <Card title="Price and GST">
          <PriceAndGst f={f} withReorder={false} />
        </Card>
        <Card title="Stock and status">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <ReorderField f={f} />
            <div className="flex items-end sm:col-span-2">
              <Checkbox label="Active" checked={f.form.is_active} onChange={(v) => f.set({ is_active: v })} description="Inactive items can’t be used on new jobs or bills. Old records keep them." />
            </div>
          </div>
        </Card>
      </div>
      <SaveBar back={back} saving={f.m.isPending} label={item ? 'Save changes' : 'Add item'} />
    </form>
  );
}
