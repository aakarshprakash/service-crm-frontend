import { useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Flag, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useLookups } from '@/lib/hooks';
import { date, money, qty, toMajor, toMinor } from '@/lib/format';
import type { Invoice, Job, Visit, VisitCharge } from '@/lib/types';
import { Button, Card, Field, Input, Modal, Select } from '@/components/ui';
import { StatusBadge } from '@/components/domain';

/** A charge on the bill while it is typed: a bill head with its amount, or one's own. */
export interface ChargeLine { key: string; bill_head_id: number | null; description: string; amount: string }

let next = 0;
const line = (bill_head_id: number | null, description: string, amount: string): ChargeLine => ({ key: `n${++next}`, bill_head_id, description, amount });

export const typedParts = (v: Visit): VisitCharge[] => (v.charges ?? []).filter((c) => c.type === 'part');
export const partsTotal = (v: Visit): number => (v.inventory_usage ?? []).reduce((a, u) => a + u.total_price, 0) + typedParts(v).reduce((a, c) => a + c.total_price, 0);

/** The charges already on the visit: saved earlier, or filled in from the office's invoice. */
export const savedLines = (v: Visit): ChargeLine[] =>
  (v.charges ?? []).filter((c) => c.type === 'service').map((c) => ({ key: `s${c.id}`, bill_head_id: c.bill_head_id, description: c.description, amount: toMajor(c.total_price) || '0' }));

/** Charges picked from the company's bill heads (the amount can be changed) or typed in. */
export function ChargesEditor({ lines, onChange, error }: { lines: ChargeLine[]; onChange: (l: ChargeLine[]) => void; error?: string }) {
  const { t } = useTranslation();
  const { data: lookups } = useLookups();
  const heads = (lookups?.bill_heads ?? []).filter((h) => !lines.some((l) => l.bill_head_id === h.id));
  const set = (key: string, patch: Partial<ChargeLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  return (
    <Field label={t('job.charges')} error={error} hint={lines.length ? undefined : t('job.chargesHint')}>
      <div className="space-y-2">
        {lines.map((l) => (
          <div key={l.key} className="flex items-center gap-2">
            {l.bill_head_id ? (
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.description}</span>
            ) : (
              <Input className="flex-1" aria-label={t('job.chargeName')} placeholder={t('job.chargeName')} maxLength={200} value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} />
            )}
            <Input className="w-28 text-right tabular-nums" inputMode="decimal" aria-label={`${l.description} ${t('job.price')}`} placeholder="0" value={l.amount} onChange={(e) => set(l.key, { amount: e.target.value.replace(/[^\d.]/g, '') })} />
            <button type="button" className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={t('action.remove')} onClick={() => onChange(lines.filter((x) => x.key !== l.key))}>
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        <Select
          value=""
          aria-label={t('job.addCharge')}
          disabled={lines.length >= 20}
          onChange={(e) => {
            const h = heads.find((x) => String(x.id) === e.target.value);
            if (h) onChange([...lines, line(h.id, h.name, toMajor(h.amount))]);
            else if (e.target.value === 'other') onChange([...lines, line(null, '', '')]);
          }}
        >
          <option value="">{t('job.addCharge')}</option>
          {heads.map((h) => <option key={h.id} value={h.id}>{h.name}{h.amount ? ` · ${money(h.amount)}` : ''}</option>)}
          <option value="other">{t('job.otherCharge')}</option>
        </Select>
      </div>
    </Field>
  );
}

/** Parts that aren't in stock: name, price and quantity, as they go on the invoice. */
export function TypedParts({ visit }: { visit: Visit }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<VisitCharge | 'new' | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['visit', visit.id] });
  const remove = useApiMutation((id: number) => api.delete(`/visits/${visit.id}/parts/${id}`), { onSuccess: refresh });
  const parts = typedParts(visit);
  return (
    <Card title={t('job.typedParts')} padded={false} actions={<Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>{t('job.typePart')}</Button>}>
      {!parts.length ? (
        <p className="px-5 py-5 text-center text-sm text-slate-500">{t('job.typedPartsHint')}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {parts.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{c.description}</p>
                <p className="text-xs text-slate-500">{qty(c.quantity)} × {money(c.unit_price)}</p>
                {!c.unit_price && !c.under_warranty && <p className="text-xs font-medium text-amber-700">{t('job.noPriceYet')}</p>}
              </div>
              <div className="flex items-center gap-1">
                <span className="mr-1 tabular-nums">{money(c.total_price)}</span>
                <button className="rounded p-1.5 text-brand-700 hover:bg-brand-50" onClick={() => setEditing(c)} aria-label={`${t('action.edit')} ${c.description}`}><Pencil className="h-4 w-4" /></button>
                <button className="rounded p-1.5 text-red-600 hover:bg-red-50" disabled={remove.isPending} onClick={() => remove.mutate(c.id)} aria-label={`${t('action.remove')} ${c.description}`}><Trash2 className="h-4 w-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <PartDialog visit={visit} part={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </Card>
  );
}

function PartDialog({ visit, part, onClose, onSaved }: { visit: Visit; part: VisitCharge | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ description: part?.description ?? '', price: part ? toMajor(part.unit_price) : '', quantity: part ? String(Number(part.quantity)) : '1' });
  const m = useApiMutation(
    () => {
      const body = { description: f.description.trim(), unit_price: toMinor(f.price), quantity: f.quantity, under_warranty: part?.under_warranty ?? false };
      return part ? api.patch(`/visits/${visit.id}/parts/${part.id}`, body) : api.post(`/visits/${visit.id}/parts`, body);
    },
    { toastValidation: false, onSuccess: () => { onSaved(); onClose(); } },
  );
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal open onClose={onClose} title={t('job.typePart')} footer={<><Button variant="secondary" onClick={onClose}>{t('action.cancel')}</Button><Button loading={m.isPending} disabled={!f.description.trim() || !(parseFloat(f.quantity) > 0)} onClick={() => m.mutate(undefined)}>{t('action.save')}</Button></>}>
      <div className="space-y-4">
        <Field label={t('job.partName')} required error={e('description')}>
          <Input autoFocus maxLength={200} value={f.description} onChange={(ev) => setF({ ...f, description: ev.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t('job.price')} (₹)`} error={e('unit_price')}>
            <Input inputMode="decimal" placeholder="0" value={f.price} onChange={(ev) => setF({ ...f, price: ev.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
          <Field label={t('job.quantity')} required error={e('quantity')}>
            <Input inputMode="decimal" value={f.quantity} onChange={(ev) => setF({ ...f, quantity: ev.target.value.replace(/[^\d.]/g, '') })} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/** A flag that the job was billed before, with the bills behind it. */
export function EarlierBills({ invoices }: { job: Job; invoices: Invoice[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!invoices.length) return null;
  const due = invoices.reduce((a, i) => a + i.balance_amount, 0);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-left text-sm text-amber-900 hover:bg-amber-100">
        <Flag className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{t('job.previouslyBilled')}</span>
          <span className="block truncate text-xs">{invoices.map((i) => `${i.invoice_number} (${money(i.total_amount)})`).join(', ')}{due > 0 ? ` · ${money(due)} ${t('job.unpaid')}` : ''}</span>
        </span>
        <span className="font-semibold">{t('job.view')}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('job.previouslyBilled')}>
        <ul className="divide-y divide-slate-100">
          {invoices.map((i) => (
            <li key={i.id} className="space-y-1 py-3 text-sm first:pt-0">
              <div className="flex items-center justify-between gap-2">
                <Link to={`/invoices/${i.id}`} className="font-semibold text-brand-700 hover:underline">{i.invoice_number}</Link>
                <StatusBadge status={i.payment_status} />
              </div>
              <p className="text-xs text-slate-500">{date(i.generated_at)}</p>
              <p className="flex justify-between"><span>{t('common.total')}</span><span className="tabular-nums">{money(i.total_amount)}</span></p>
              <p className="flex justify-between"><span>{t('common.paid')}</span><span className="tabular-nums">{money(i.paid_amount)}</span></p>
              {i.balance_amount > 0 && <p className="flex justify-between font-semibold text-amber-800"><span>{t('common.balance')}</span><span className="tabular-nums">{money(i.balance_amount)}</span></p>}
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
