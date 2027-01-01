import { useState, type ChangeEvent } from 'react';
import { PackageCheck, PackagePlus, Pencil, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money, qty, toMinor, today } from '@/lib/format';
import type { Job, JobPart } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, Select } from '@/components/ui';

const STATUS: Record<JobPart['status'], { text: string; tone: 'amber' | 'blue' | 'sky' | 'violet' | 'green' | 'slate' | 'red' }> = {
  to_order: { text: 'To order', tone: 'amber' },
  ordered: { text: 'Ordered', tone: 'blue' },
  reordered: { text: 'Re-ordered', tone: 'sky' },
  partly_received: { text: 'Partly arrived', tone: 'violet' },
  received: { text: 'Arrived', tone: 'green' },
  returned: { text: 'Returned', tone: 'slate' },
  cancelled: { text: 'Cancelled', tone: 'red' },
};

/** Returned and cancelled parts aren't coming: the job doesn't wait for them. Same rule as the server. */
export const isClosedPart = (p: JobPart) => p.status === 'returned' || p.status === 'cancelled';

const COVERAGE: Record<NonNullable<JobPart['coverage']>, string> = { warranty: 'Warranty', non_warranty: 'Not warranty' };

const isOverdue = (p: JobPart) => !!p.expected_on && p.status !== 'received' && !isClosedPart(p) && p.expected_on < today();

const asForm = (p?: JobPart) => ({
  part_name: p?.part_name ?? '',
  part_code: p?.part_code ?? '',
  status: p?.status ?? 'to_order',
  coverage: p?.coverage ?? '',
  cost: p?.cost != null ? String(p.cost / 100) : '',
  quantity_needed: p?.quantity_needed?.toString() ?? '',
  quantity_ordered: p?.quantity_ordered?.toString() ?? '',
  quantity_received: p?.quantity_received?.toString() ?? '',
  ordered_on: p?.ordered_on ?? '',
  expected_on: p?.expected_on ?? '',
  received_on: p?.received_on ?? '',
  supplier: p?.supplier ?? '',
  reference: p?.reference ?? '',
});
type PartForm = ReturnType<typeof asForm>;

/** The form for Mark arrived: status Arrived and, if nothing is filled in yet, everything needed or ordered as received. */
const asArrived = (p: JobPart): PartForm => ({
  ...asForm(p),
  status: 'received',
  quantity_received: (p.quantity_received || p.quantity_needed || p.quantity_ordered)?.toString() ?? '',
  received_on: p.received_on ?? today(),
});

/** Everything the form sends, in the server's shape: blanks go as null. */
function body(f: PartForm) {
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const text = (v: string) => v.trim() || null;
  return {
    part_name: f.part_name.trim(),
    part_code: text(f.part_code),
    status: f.status,
    coverage: f.coverage || null,
    cost: f.cost.trim() === '' ? null : toMinor(f.cost),
    quantity_needed: num(f.quantity_needed),
    quantity_ordered: num(f.quantity_ordered),
    quantity_received: num(f.quantity_received),
    ordered_on: text(f.ordered_on),
    expected_on: text(f.expected_on),
    received_on: text(f.received_on),
    supplier: text(f.supplier),
    reference: text(f.reference),
  };
}

/** Where a part pending job's parts are, for the job list's badge and filter. Same rule as the server's partOrder filter. */
export const PART_ORDER = {
  not_ordered: { text: 'Part not ordered', pill: 'bg-red-50 text-red-700' },
  ordered: { text: 'Part ordered', pill: 'bg-blue-50 text-blue-700' },
  arrived: { text: 'Parts arrived', pill: 'bg-emerald-50 text-emerald-700' },
} as const;

/** A small pill, sized like the list's "2d old" one. */
export function PartOrderBadge({ job, className }: { job: Job; className?: string }) {
  if (job.status !== 'part_pending' || job.parts_count === undefined) return null;
  const state = !job.parts_count || job.parts_to_order_count ? 'not_ordered' : job.parts_waiting_count ? 'ordered' : 'arrived';
  return <span className={cn('inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium', PART_ORDER[state].pill, className)}>{PART_ORDER[state].text}</span>;
}

type Editing = { part?: JobPart; arriving?: boolean };

/** Parts ordered for the job: what, how many, from whom, when expected and what has arrived. */
export function JobPartsCard({ job, canManage }: { job: Job; canManage: boolean }) {
  const parts = job.parts ?? [];
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<JobPart | null>(null);
  const remove = useApiMutation((p: JobPart) => api.delete(`/jobs/${job.id}/parts/${p.id}`), {
    invalidate: [['job', String(job.id)], ['jobs']],
    onSuccess: () => setRemoving(null),
  });

  if (!parts.length && !canManage) return null;
  const live = parts.filter((p) => !isClosedPart(p));
  const allArrived = job.status === 'part_pending' && live.length > 0 && live.every((p) => p.status === 'received');
  const totalCost = parts.reduce((sum, p) => sum + (isClosedPart(p) ? 0 : p.cost ?? 0), 0);

  return (
    <Card
      title={`Parts ordered${parts.length ? ` (${parts.length})` : ''}`}
      actions={canManage && (
        <Button size="sm" icon={<PackagePlus className="h-4 w-4" />} onClick={() => setEditing({})}>
          Order part
        </Button>
      )}
    >
      {!parts.length ? (
        <p className="text-sm text-slate-500">No parts ordered for this job. Use Order part to note a part the job needs, and update it when it arrives.</p>
      ) : (
        <ul className="-my-1 divide-y divide-slate-100">
          {parts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 space-y-1 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                  <span className={cn(isClosedPart(p) && 'text-slate-500 line-through')}>{p.part_name}</span>
                  {p.part_code && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-normal text-slate-600" title="Part code">{p.part_code}</span>}
                  <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].text}</Badge>
                  {p.coverage && <Badge tone={p.coverage === 'warranty' ? 'green' : 'amber'}>{COVERAGE[p.coverage]}</Badge>}
                  {isOverdue(p) && <Badge tone="red">Overdue</Badge>}
                </p>
                <p className="text-xs text-slate-600">
                  {[
                    p.quantity_needed != null && `Needed ${qty(p.quantity_needed)}`,
                    p.quantity_ordered != null && `Ordered ${qty(p.quantity_ordered)}`,
                    p.quantity_received != null && `Arrived ${qty(p.quantity_received)}`,
                    p.ordered_on && `Ordered on ${date(p.ordered_on)}`,
                    p.expected_on && `Expected ${date(p.expected_on)}`,
                    p.received_on && `Arrived on ${date(p.received_on)}`,
                    p.cost != null && `Cost ${money(p.cost)}`,
                  ].filter(Boolean).join(' · ') || 'No quantity or dates yet'}
                </p>
                {(p.supplier || p.reference) && (
                  <p className="text-xs text-slate-500">{[p.supplier && `Supplier: ${p.supplier}`, p.reference && `Ref: ${p.reference}`].filter(Boolean).join(' · ')}</p>
                )}
              </div>
              {canManage && (
                <div className="flex shrink-0 items-center gap-1">
                  {p.status !== 'received' && !isClosedPart(p) && (
                    <Button size="sm" variant="success" icon={<PackageCheck className="h-4 w-4" />} onClick={() => setEditing({ part: p, arriving: true })}>
                      Mark arrived
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" icon={<Pencil className="h-4 w-4" />} onClick={() => setEditing({ part: p })} aria-label={`Edit ${p.part_name}`} />
                  <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Trash2 className="h-4 w-4" />} onClick={() => setRemoving(p)} aria-label={`Remove ${p.part_name}`} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {totalCost > 0 && (
        <p className="mt-2 border-t border-slate-100 pt-2 text-right text-sm text-slate-600">
          Parts cost <span className="font-semibold tabular-nums text-slate-900">{money(totalCost)}</span>
        </p>
      )}
      {allArrived && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          All parts have arrived. Press Part received at the top when the job can go ahead.
        </p>
      )}

      {editing && <PartDialog job={job} part={editing.part} arriving={editing.arriving} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
        loading={remove.isPending}
        title="Remove this part?"
        message={`${removing?.part_name ?? 'The part'} is taken off this job. This is noted in the job's activity.`}
        confirmLabel="Remove part"
      />
    </Card>
  );
}

function PartDialog({ job, part, arriving, onClose }: { job: Job; part?: JobPart; arriving?: boolean; onClose: () => void }) {
  const [form, setForm] = useState(() => (part && arriving ? asArrived(part) : asForm(part)));
  const set = (k: keyof PartForm) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const m = useApiMutation(
    (b: object) => (part ? api.patch(`/jobs/${job.id}/parts/${part.id}`, b) : api.post(`/jobs/${job.id}/parts`, b)),
    { toastValidation: false, invalidate: [['job', String(job.id)], ['jobs']], onSuccess: onClose },
  );
  const err = (k: string) => fieldError(m.error, k);
  const number = (k: 'quantity_needed' | 'quantity_ordered' | 'quantity_received') => (
    <Input type="number" inputMode="decimal" min={0} step="any" value={form[k]} onChange={set(k)} invalid={!!err(k)} />
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={arriving ? 'Mark part arrived' : part ? 'Edit part' : 'Order part'}
      description={arriving
        ? 'Check how many arrived. If only some came, set the status to Partly arrived. The technician is told.'
        : 'Only the part name is needed now. Fill in the rest and change the status as the order goes ahead. The technician is told when it is ordered and when it arrives.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Go back</Button>
          <Button
            variant={arriving ? 'success' : undefined}
            loading={m.isPending}
            disabled={!form.part_name.trim()}
            onClick={() => m.mutate(body(form))}
          >
            {arriving ? 'Mark arrived' : part ? 'Save' : 'Add part'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Part name" required error={err('part_name')}>
          <Input autoFocus={!arriving} maxLength={150} value={form.part_name} onChange={set('part_name')} placeholder="e.g. PCB, fan motor, compressor 1.5 ton" invalid={!!err('part_name')} />
        </Field>
        <Field label="Part code" error={err('part_code')} hint="Optional. The job can be found by it in Jobs search.">
          <Input maxLength={60} value={form.part_code} onChange={set('part_code')} placeholder="e.g. LW-PCB-1200" invalid={!!err('part_code')} />
        </Field>
        <Field label="Status" error={err('status')}>
          <Select value={form.status} onChange={set('status')} invalid={!!err('status')}>
            {Object.entries(STATUS).map(([value, s]) => <option key={value} value={value}>{s.text}</option>)}
          </Select>
        </Field>
        <Field label="Warranty" error={err('coverage')}>
          <Select value={form.coverage} onChange={set('coverage')} invalid={!!err('coverage')}>
            <option value="">Not set</option>
            <option value="warranty">Warranty</option>
            <option value="non_warranty">Not warranty</option>
          </Select>
        </Field>
        <Field label="Cost" error={err('cost')} hint="What this part order cost.">
          <Input type="number" inputMode="decimal" min={0} step="0.01" value={form.cost} onChange={set('cost')} placeholder="0.00" invalid={!!err('cost')} />
        </Field>
        <Field label="Quantity needed" error={err('quantity_needed')}>{number('quantity_needed')}</Field>
        <Field label="Quantity ordered" error={err('quantity_ordered')}>{number('quantity_ordered')}</Field>
        <Field label="Quantity received" error={err('quantity_received')}>{number('quantity_received')}</Field>
        <Field label="Order date" error={err('ordered_on')}>
          <Input type="date" value={form.ordered_on} onChange={set('ordered_on')} />
        </Field>
        <Field label="Expected date" error={err('expected_on')}>
          <Input type="date" value={form.expected_on} onChange={set('expected_on')} />
        </Field>
        <Field label="Arrived on" error={err('received_on')} hint="Filled in with today when marked arrived." className="sm:col-span-2">
          <Input type="date" max={today()} value={form.received_on} onChange={set('received_on')} invalid={!!err('received_on')} />
        </Field>
        <Field label="Supplier" error={err('supplier')}>
          <Input maxLength={150} value={form.supplier} onChange={set('supplier')} placeholder="e.g. Lloyd depot" />
        </Field>
        <Field label="Reference" error={err('reference')} hint="PO, order or docket number.">
          <Input maxLength={100} value={form.reference} onChange={set('reference')} />
        </Field>
      </div>
    </Modal>
  );
}
