import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api, type Paginated } from '@/lib/api';
import { fieldError, useApiMutation, useLookups, useStaffOptions } from '@/lib/hooks';
import { date, money, toMajor, toMinor } from '@/lib/format';
import { cn, getPosition } from '@/lib/utils';
import type { Named } from '@/lib/types';
import { WorkingDaysPicker, workingDaysLabel } from '@/pages/hr/employeeParts';
import { UpiQr, upiLink } from '@/components/upi';
import { Badge, Button, Card, Checkbox, ConfirmDialog, DataTable, EmptyState, Field, FilterBar, Input, Modal, Pagination, SearchInput, Select, Textarea, toast } from '@/components/ui';

export const MASTER_TYPES = [
  { key: 'bill-heads', label: 'Bill heads', hint: 'What you charge for on a visit, e.g. Service charge ₹800 or Site visit ₹300. Technicians pick one and the amount is filled in; they can change it or type another charge.' },
  { key: 'action-taken-options', label: 'Action taken', hint: 'Outcome options technicians pick when closing a visit.' },
  { key: 'complaint-types', label: 'Complaint types', hint: '' },
  { key: 'complaint-summaries', label: 'Complaint summaries', hint: 'Optional sub-types under a complaint type.' },
  { key: 'brands', label: 'Brands', hint: '' },
  { key: 'categories', label: 'Product categories', hint: '' },
  { key: 'products', label: 'Products / models', hint: '' },
  { key: 'dealers', label: 'Dealers', hint: '' },
  { key: 'branches', label: 'Branches', hint: 'Service centres / warehouses holding stock.' },
  { key: 'service-locations', label: 'Service locations', hint: 'Areas you serve. Link technicians to each one so new jobs there can be auto-assigned.' },
  { key: 'expense-categories', label: 'Expense categories', hint: 'Heads for recording expenses, e.g. Fuel, Rent, Salaries.' },
  { key: 'income-categories', label: 'Income categories', hint: 'Kinds of money received without an invoice, e.g. Service charge (no bill), Scrap sale, Commission.' },
  { key: 'upi-accounts', label: 'UPI accounts', hint: 'UPI IDs you collect into. They are printed as a “scan to pay” QR on invoices and shown to technicians when collecting.' },
  { key: 'shifts', label: 'Shifts', hint: 'Working hours and working days. Set a company default, and give staff their own under Workforce → Employees. Used to spot late arrival, early leaving and extra time. The pay rules on this page decide what they do to pay.' },
  { key: 'leave-types', label: 'Leave types', hint: 'Types of leave staff can apply for, with a yearly quota (0 = not tracked). Unpaid leave is deducted in payroll.' },
  { key: 'holidays', label: 'Holidays', hint: 'Company holidays. They are paid days off and not counted against leave.' },
] as const;

type MasterRow = Named & { amount?: number; start_time?: string; end_time?: string; grace_minutes?: number; weekly_offs?: number[] | null; is_active: boolean; model_name?: string; brand?: Named | null; category?: Named | null; complaint_type?: Named | null; complaint_type_id?: number | null; brand_id?: number | null; category_id?: number | null; contact?: string | null; phone?: string | null; code?: string | null; city?: string | null; address?: string | null; pincodes?: string | null; technicians?: Named[]; technicians_count?: number;
  vpa?: string; payee_name?: string; is_default?: boolean; branch_id?: number | null; branch?: Named | null;
  annual_quota?: number; is_paid?: boolean; date?: string; lat?: number | null; lng?: number | null; geofence_radius?: number | null };

type MasterKey = (typeof MASTER_TYPES)[number]['key'];

/** The lists that belong to attendance; they live under Attendance & pay rules, not Master data. */
export const ATTENDANCE_MASTERS: readonly MasterKey[] = ['shifts', 'holidays', 'leave-types'];

/** Lists of master data with add / edit / delete. `only` or `hide` choose which lists are offered. */
export function MasterData({ only, hide }: { only?: readonly MasterKey[]; hide?: readonly MasterKey[] }) {
  const list = MASTER_TYPES.filter((t) => (!only || only.includes(t.key)) && !hide?.includes(t.key));
  const [type, setType] = useState<MasterKey>(list[0]!.key);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<MasterRow | 'new' | null>(null);
  const [deleting, setDeleting] = useState<MasterRow | null>(null);
  const q = useQuery({ queryKey: ['master', type, search, page], queryFn: () => api.get<Paginated<MasterRow>>(`/master/${type}`, { search, page }) });
  const del = useApiMutation((row: MasterRow) => api.delete(`/master/${type}/${row.id}`), { invalidate: [['master'], ['lookups']], onSuccess: () => setDeleting(null) });
  const current = MASTER_TYPES.find((t) => t.key === type)!;

  return (
    <div className={cn('grid gap-6', list.length > 1 && 'lg:grid-cols-4')}>
      <nav className={cn('flex gap-1 overflow-x-auto lg:flex-col', list.length < 2 && 'hidden')}>
        {list.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setType(t.key);
              setPage(1);
              setSearch('');
            }}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm font-medium ${type === t.key ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <Card className={cn(list.length > 1 && 'lg:col-span-3')} padded={false} title={current.label} actions={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>Add</Button>}>
        {current.hint && <p className="border-b border-slate-100 px-5 py-2 text-xs text-slate-500">{current.hint}</p>}
        <FilterBar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} className="sm:w-64" />
        </FilterBar>
        <DataTable
          rows={q.data?.data}
          loading={q.isFetching}
          empty={<EmptyState title="Nothing configured yet" />}
          columns={[
            { key: 'name', header: 'Name', render: (r) => <span className="font-medium text-slate-900">{r.model_name ?? r.name}</span> },
            ...(type === 'products' ? [{ key: 'brand', header: 'Brand / category', render: (r: MasterRow) => [r.brand?.name, r.category?.name].filter(Boolean).join(' · ') || '—' }] : []),
            ...(type === 'complaint-summaries' ? [{ key: 'ct', header: 'Complaint type', render: (r: MasterRow) => r.complaint_type?.name ?? '—' }] : []),
            ...(type === 'dealers' ? [{ key: 'c', header: 'Contact', render: (r: MasterRow) => [r.contact, r.phone].filter(Boolean).join(' · ') || '—' }] : []),
            ...(type === 'branches'
              ? [
                  { key: 'city', header: 'City', render: (r: MasterRow) => r.city ?? '—' },
                  { key: 'fence', header: 'Geofence', render: (r: MasterRow) => (r.lat != null && r.geofence_radius ? <span className="text-sm">{r.geofence_radius} m</span> : <span className="text-xs text-slate-400">Not set</span>) },
                ]
              : []),
            ...(type === 'upi-accounts'
              ? [
                  { key: 'vpa', header: 'UPI ID', render: (r: MasterRow) => <span className="font-mono text-sm">{r.vpa}</span> },
                  { key: 'payee', header: 'Payee / branch', render: (r: MasterRow) => <span className="text-sm">{r.payee_name}{r.branch && <span className="block text-xs text-slate-500">{r.branch.name}</span>}</span> },
                  { key: 'def', header: '', render: (r: MasterRow) => (r.is_default ? <Badge tone="blue">Default</Badge> : null) },
                ]
              : []),
            ...(type === 'leave-types'
              ? [
                  { key: 'quota', header: 'Days / year', render: (r: MasterRow) => (r.annual_quota ? r.annual_quota : '—') },
                  { key: 'paid', header: 'Pay', render: (r: MasterRow) => <Badge tone={r.is_paid ? 'green' : 'amber'}>{r.is_paid ? 'Paid' : 'Unpaid'}</Badge> },
                ]
              : []),
            ...(type === 'shifts'
              ? [
                  { key: 'hours', header: 'Hours', render: (r: MasterRow) => <span className="tabular-nums">{r.start_time}–{r.end_time}</span> },
                  { key: 'days', header: 'Working days', render: (r: MasterRow) => workingDaysLabel(r.weekly_offs) },
                  { key: 'grace', header: 'Grace', render: (r: MasterRow) => `${r.grace_minutes ?? 0} min` },
                  { key: 'def', header: '', render: (r: MasterRow) => (r.is_default ? <Badge tone="blue">Default</Badge> : null) },
                ]
              : []),
            ...(type === 'bill-heads' ? [{ key: 'amount', header: 'Amount', render: (r: MasterRow) => <span className="tabular-nums">{money(r.amount ?? 0)}</span> }] : []),
            ...(type === 'holidays' ? [{ key: 'date', header: 'Date', render: (r: MasterRow) => date(r.date) }] : []),
            ...(type === 'service-locations'
              ? [
                  { key: 'city', header: 'City / PIN codes', render: (r: MasterRow) => <span className="text-sm">{r.city ?? '—'}{r.pincodes && <span className="block max-w-xs truncate text-xs text-slate-500">{r.pincodes}</span>}</span> },
                  {
                    key: 'techs',
                    header: 'Technicians',
                    render: (r: MasterRow) =>
                      r.technicians?.length ? <span className="text-sm">{r.technicians.map((t) => t.name).join(', ')}</span> : <span className="text-xs text-amber-700">None – jobs here can’t be auto-assigned</span>,
                  },
                ]
              : []),
            { key: 'active', header: 'Status', render: (r) => <Badge tone={r.is_active ? 'green' : 'slate'}>{r.is_active ? 'Active' : 'Inactive'}</Badge> },
            {
              key: 'act',
              header: '',
              className: 'text-right',
              render: (r) => (
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" aria-label="Edit" onClick={() => setEditing(r)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Delete" className="text-red-600" onClick={() => setDeleting(r)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
        <Pagination meta={q.data?.meta} onPage={setPage} />
      </Card>
      {editing && <MasterDialog type={type} row={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete “${deleting?.model_name ?? deleting?.name}”?`}
        message="If it is already used on jobs or stock it will be deactivated instead, so history stays intact."
        confirmLabel="Delete"
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </div>
  );
}

function MasterDialog({ type, row, onClose }: { type: string; row: MasterRow | null; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const [form, setForm] = useState<Record<string, string | boolean>>({
    name: row?.name ?? '',
    model_name: row?.model_name ?? '',
    brand_id: String(row?.brand_id ?? ''),
    category_id: String(row?.category_id ?? ''),
    complaint_type_id: String(row?.complaint_type_id ?? ''),
    contact: row?.contact ?? '',
    phone: row?.phone ?? '',
    code: row?.code ?? '',
    city: row?.city ?? '',
    address: row?.address ?? '',
    pincodes: row?.pincodes ?? '',
    vpa: row?.vpa ?? '',
    payee_name: row?.payee_name ?? '',
    branch_id: String(row?.branch_id ?? ''),
    is_default: row?.is_default ?? false,
    start_time: row?.start_time ?? '09:00',
    end_time: row?.end_time ?? '18:00',
    grace_minutes: String(row?.grace_minutes ?? 10),
    annual_quota: String(row?.annual_quota ?? ''),
    is_paid: row?.is_paid ?? true,
    date: row?.date ?? '',
    amount: row?.amount != null ? toMajor(row.amount) || '0' : '',
    lat: row?.lat != null ? String(row.lat) : '',
    lng: row?.lng != null ? String(row.lng) : '',
    geofence_radius: row?.geofence_radius ? String(row.geofence_radius) : '',
    is_active: row?.is_active ?? true,
  });
  const [locating, setLocating] = useState(false);
  const useMyLocation = async () => {
    setLocating(true);
    try {
      const pos = await getPosition(10000);
      setForm((f) => ({ ...f, lat: String(pos.lat), lng: String(pos.lng), geofence_radius: f.geofence_radius || '200' }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLocating(false);
    }
  };
  const { data: techs } = useStaffOptions('technician');
  const [techIds, setTechIds] = useState<number[]>(row?.technicians?.map((t) => t.id) ?? []);
  const [offs, setOffs] = useState<number[]>(row?.weekly_offs ?? [7]);
  const body = () => {
    const base: Record<string, unknown> = { is_active: form.is_active };
    if (type === 'products') Object.assign(base, { model_name: form.model_name, brand_id: form.brand_id || null, category_id: form.category_id || null });
    else base.name = form.name;
    if (type === 'complaint-summaries') base.complaint_type_id = form.complaint_type_id || null;
    if (type === 'dealers') Object.assign(base, { contact: form.contact || null, phone: form.phone || null });
    if (type === 'branches')
      Object.assign(base, {
        code: form.code || null, city: form.city || null, address: form.address || null, phone: form.phone || null,
        lat: form.lat === '' ? null : Number(form.lat), lng: form.lng === '' ? null : Number(form.lng),
        geofence_radius: form.geofence_radius === '' ? null : Number(form.geofence_radius),
      });
    if (type === 'upi-accounts') Object.assign(base, { vpa: String(form.vpa).trim(), payee_name: form.payee_name, branch_id: form.branch_id || null, is_default: form.is_default });
    if (type === 'leave-types') Object.assign(base, { code: form.code || null, annual_quota: form.annual_quota === '' ? 0 : Number(form.annual_quota), is_paid: form.is_paid });
    if (type === 'holidays') base.date = form.date;
    if (type === 'bill-heads') base.amount = toMinor(String(form.amount));
    if (type === 'shifts') Object.assign(base, { start_time: form.start_time, end_time: form.end_time, grace_minutes: form.grace_minutes === '' ? 0 : Number(form.grace_minutes), weekly_offs: offs, is_default: form.is_default });
    if (type === 'service-locations') Object.assign(base, { code: form.code || null, city: form.city || null, pincodes: form.pincodes || null, technician_ids: techIds });
    return base;
  };
  const m = useApiMutation(() => (row ? api.patch(`/master/${type}/${row.id}`, body()) : api.post(`/master/${type}`, body())), { invalidate: [['master'], ['lookups']], toastValidation: false, onSuccess: onClose, success: 'Saved.' });
  const e = (n: string) => fieldError(m.error, n);
  const text = (k: string, lbl: string, required = false) => (
    <Field label={lbl} required={required} error={e(k)}>
      <Input value={String(form[k] ?? '')} onChange={(ev) => setForm({ ...form, [k]: ev.target.value })} />
    </Field>
  );
  return (
    <Modal open onClose={onClose} title={row ? 'Edit' : 'Add'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={() => m.mutate(undefined)}>Save</Button></>}>
      <div className="space-y-4">
        {type === 'products' ? (
          <>
            {text('model_name', 'Model name', true)}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Brand">
                <Select value={String(form.brand_id)} onChange={(ev) => setForm({ ...form, brand_id: ev.target.value })}>
                  <option value="">—</option>
                  {lookups?.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
              <Field label="Category">
                <Select value={String(form.category_id)} onChange={(ev) => setForm({ ...form, category_id: ev.target.value })}>
                  <option value="">—</option>
                  {lookups?.categories.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
            </div>
          </>
        ) : (
          text('name', 'Name', true)
        )}
        {type === 'complaint-summaries' && (
          <Field label="Complaint type">
            <Select value={String(form.complaint_type_id)} onChange={(ev) => setForm({ ...form, complaint_type_id: ev.target.value })}>
              <option value="">Any</option>
              {lookups?.complaint_types.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
        )}
        {type === 'dealers' && (
          <div className="grid gap-4 sm:grid-cols-2">
            {text('contact', 'Contact person')}
            {text('phone', 'Phone')}
          </div>
        )}
        {type === 'branches' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('code', 'Code')}
              {text('city', 'City')}
              {text('phone', 'Phone')}
              {text('address', 'Address')}
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-900">Attendance geofence</p>
                  <p className="text-xs text-slate-500">Staff of this branch punch in within this distance of the office. Turn it on in Preferences.</p>
                </div>
                <Button size="sm" variant="secondary" loading={locating} onClick={useMyLocation}>
                  Use my location
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {text('lat', 'Latitude')}
                {text('lng', 'Longitude')}
                {text('geofence_radius', 'Radius (m)')}
              </div>
            </div>
          </>
        )}
        {type === 'upi-accounts' && (
          <>
            <Field label="UPI ID" required error={e('vpa')} hint="As shown in your bank / UPI app, e.g. servon@okhdfcbank">
              <Input value={String(form.vpa)} onChange={(ev) => setForm({ ...form, vpa: ev.target.value })} placeholder="name@bank" />
            </Field>
            <Field label="Payee name" required error={e('payee_name')} hint="The account holder name customers see when they scan.">
              <Input value={String(form.payee_name)} onChange={(ev) => setForm({ ...form, payee_name: ev.target.value })} />
            </Field>
            {(lookups?.branches.length ?? 0) > 1 && (
              <Field label="Branch" hint="Optional: use this UPI ID for one branch’s invoices.">
                <Select value={String(form.branch_id)} onChange={(ev) => setForm({ ...form, branch_id: ev.target.value })}>
                  <option value="">All branches</option>
                  {lookups?.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
            )}
            <Checkbox label="Default UPI account" checked={Boolean(form.is_default)} onChange={(v) => setForm({ ...form, is_default: v })} />
            {form.vpa && form.payee_name && (
              <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3">
                <UpiQr link={upiLink({ vpa: String(form.vpa), payee_name: String(form.payee_name) }, 100, 'Test')} size={96} />
                <p className="text-xs text-slate-600">Scan this test QR (₹1) with your phone to check the UPI ID before saving.</p>
              </div>
            )}
          </>
        )}
        {type === 'leave-types' && (
          <div className="grid grid-cols-2 gap-4">
            {text('code', 'Short code')}
            <Field label="Days per year" error={e('annual_quota')} hint="0 = not limited">
              <Input inputMode="decimal" value={String(form.annual_quota)} onChange={(ev) => setForm({ ...form, annual_quota: ev.target.value.replace(/[^\d.]/g, '') })} />
            </Field>
            <div className="col-span-2">
              <Checkbox label="Paid leave" description="Unpaid leave is deducted from salary as loss of pay." checked={Boolean(form.is_paid)} onChange={(v) => setForm({ ...form, is_paid: v })} />
            </div>
          </div>
        )}
        {type === 'shifts' && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Starts" required error={e('start_time')}>
                <Input type="time" value={String(form.start_time)} onChange={(ev) => setForm({ ...form, start_time: ev.target.value })} />
              </Field>
              <Field label="Ends" required error={e('end_time')} hint="Same day. Overnight shifts aren't supported yet.">
                <Input type="time" value={String(form.end_time)} onChange={(ev) => setForm({ ...form, end_time: ev.target.value })} />
              </Field>
              <Field label="Grace (minutes)" error={e('grace_minutes')} hint="Arriving within this isn't late.">
                <Input inputMode="numeric" value={String(form.grace_minutes)} onChange={(ev) => setForm({ ...form, grace_minutes: ev.target.value.replace(/\D/g, '') })} />
              </Field>
            </div>
            <Field label="Working days" error={e('weekly_offs') ?? e('weekly_offs.0')} hint={`${workingDaysLabel(offs)}. The other days are the weekly off: paid, and never marked absent. A person can be given different days in Workforce → Employees.`}>
              <WorkingDaysPicker offs={offs} onChange={setOffs} />
            </Field>
            <Checkbox label="Company default" description="Applies to everyone without their own shift." checked={Boolean(form.is_default)} onChange={(v) => setForm({ ...form, is_default: v })} />
          </>
        )}
        {type === 'bill-heads' && (
          <Field label="Usual amount (₹)" required error={e('amount')} hint="Filled in on the bill; the technician can change it there. 0 if it differs every time.">
            <Input inputMode="decimal" value={String(form.amount)} onChange={(ev) => setForm({ ...form, amount: ev.target.value.replace(/[^\d.]/g, '') })} placeholder="800" />
          </Field>
        )}
        {type === 'holidays' && (
          <Field label="Date" required error={e('date')}>
            <Input type="date" value={String(form.date)} onChange={(ev) => setForm({ ...form, date: ev.target.value })} />
          </Field>
        )}
        {type === 'service-locations' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {text('code', 'Code')}
              {text('city', 'City')}
            </div>
            <Field label="PIN codes covered" error={e('pincodes')} hint="Separate with commas or spaces. Used to suggest this location for a customer.">
              <Textarea rows={2} value={String(form.pincodes)} onChange={(ev) => setForm({ ...form, pincodes: ev.target.value })} />
            </Field>
            <Field label="Technicians who cover this location" error={e('technician_ids')}>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {!techs?.length && <p className="px-1 py-2 text-sm text-slate-500">No technicians yet.</p>}
                {techs?.map((t) => (
                  <Checkbox
                    key={t.id}
                    label={t.name}
                    checked={techIds.includes(t.id)}
                    onChange={(v) => setTechIds((ids) => (v ? [...ids, t.id] : ids.filter((i) => i !== t.id)))}
                  />
                ))}
              </div>
            </Field>
          </>
        )}
        <Checkbox label="Active" checked={Boolean(form.is_active)} onChange={(v) => setForm({ ...form, is_active: v })} />
      </div>
    </Modal>
  );
}
