import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Clock3, X } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation, useListQuery } from '@/lib/hooks';
import { date, relative, today } from '@/lib/format';
import type { PunchCorrection } from '@/lib/types';
import { Badge, Button, Card, DataTable, EmptyState, Field, FilterBar, Input, Modal, PageHeader, Pagination, Select, Textarea } from '@/components/ui';
import { LEAVE_TONE } from './LeaveRequests';

export const REASONS: Record<string, string> = {
  forgot_out: 'Forgot to punch out',
  forgot_in: 'Forgot to punch in',
  field_work: 'Was on field work / at a customer',
  wrong_time: 'Punch time is wrong',
  other: 'Something else',
};

const reasonLabel = (r: string | null) => (r ? (REASONS[r.split(':')[0]] ?? r) + (r.includes(':') ? `: ${r.slice(r.indexOf(':') + 1).trim()}` : '') : '—');

const CORRECTION_KEYS = [['my-corrections'], ['my-attendance'], ['hr-corrections'], ['hr'], ['attendance-waiting']];

/** Staff side: ask for a day's punches to be corrected, and see what was decided. */
export function MyCorrections() {
  const q = useQuery({ queryKey: ['my-corrections'], queryFn: () => api.get<Envelope<PunchCorrection[]>>('/my/punch-corrections').then((r) => r.data) });
  const [asking, setAsking] = useState(false);
  const cancel = useApiMutation((id: number) => api.post(`/my/punch-corrections/${id}/cancel`), { invalidate: CORRECTION_KEYS });
  return (
    <Card
      title="Punch corrections"
      actions={
        <Button size="sm" variant="secondary" icon={<Clock3 className="h-4 w-4" />} onClick={() => setAsking(true)}>
          Fix a punch
        </Button>
      }
    >
      <p className="mb-3 text-sm text-slate-500">Forgot to punch in or out, or the time is wrong? Send the right times. The office approves them before payroll.</p>
      {!q.data?.length ? (
        <p className="text-sm text-slate-500">No corrections asked for.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {q.data.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-2 py-2.5 text-sm">
              <div>
                <p className="font-medium text-slate-900">
                  {date(c.date)} · {c.in_time}–{c.out_time}
                </p>
                <p className="text-xs text-slate-500">{reasonLabel(c.reason)}</p>
                {c.decision_note && <p className="text-xs text-slate-500">“{c.decision_note}”</p>}
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge tone={LEAVE_TONE[c.status]}>{c.status}</Badge>
                {c.status === 'pending' && (
                  <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => cancel.mutate(c.id)}>
                    Cancel
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {asking && <FixPunchDialog onClose={() => setAsking(false)} />}
    </Card>
  );
}

function FixPunchDialog({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ date: '', in_time: '', out_time: '', reason: 'forgot_out', note: '' });
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const m = useApiMutation(() => api.post('/my/punch-corrections', { ...form, note: form.note.trim() || null }), { invalidate: CORRECTION_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title="Fix a punch"
      description="Enter when you really started and finished that day. The office checks it before it counts."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={m.isPending} disabled={!form.date || !form.in_time || !form.out_time} onClick={() => m.mutate(undefined)}>Send for approval</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Day" required error={e('date')}>
          <Input type="date" max={today()} value={form.date} onChange={(ev) => set({ date: ev.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Punch in" required error={e('in_time')}>
            <Input type="time" value={form.in_time} onChange={(ev) => set({ in_time: ev.target.value })} />
          </Field>
          <Field label="Punch out" required error={e('out_time')}>
            <Input type="time" value={form.out_time} onChange={(ev) => set({ out_time: ev.target.value })} />
          </Field>
        </div>
        <Field label="What happened" required error={e('reason')}>
          <Select value={form.reason} onChange={(ev) => set({ reason: ev.target.value })}>
            {Object.entries(REASONS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
        </Field>
        <Field label={form.reason === 'other' ? 'Details' : 'Details (optional)'} required={form.reason === 'other'} error={e('note')}>
          <Textarea rows={2} maxLength={300} value={form.note} onChange={(ev) => set({ note: ev.target.value })} placeholder="e.g. Phone battery died at the customer’s place" />
        </Field>
      </div>
    </Modal>
  );
}

/** Office side: approve or reject the corrections staff asked for. */
export default function PunchCorrectionsPage() {
  const { user } = useAuth();
  const list = useListQuery<PunchCorrection>('hr-corrections', '/hr/punch-corrections', { status: 'pending' });
  const [deciding, setDeciding] = useState<{ row: PunchCorrection; status: 'approved' | 'rejected' } | null>(null);
  const f = list.filters;
  return (
    <>
      <PageHeader title="Punch corrections" description="Staff who forgot to punch, or punched at the wrong time, send the right times here. Approved times replace that day’s punches in attendance and payroll; the original punches are kept." />
      <Card padded={false}>
        <FilterBar>
          <Select value={f.status ?? ''} onChange={(ev) => list.setFilter('status', ev.target.value || 'pending,approved,rejected,cancelled')} className="sm:w-48" aria-label="Status">
            <option value="pending">Waiting ({(list.data?.meta.pending as number) ?? 0})</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="pending,approved,rejected,cancelled">All</option>
          </Select>
        </FilterBar>
        <DataTable
          rows={list.data?.data}
          loading={list.isFetching}
          empty={<EmptyState title={f.status === 'pending' ? 'Nothing waiting' : 'No corrections'} message="When staff use “Fix a punch”, their requests appear here." />}
          columns={[
            { key: 'who', header: 'Staff', render: (c) => <div><p className="font-medium text-slate-900">{c.user?.name}</p><p className="text-xs text-slate-500">Asked {relative(c.created_at)}</p></div> },
            { key: 'day', header: 'Day and times', render: (c) => <div><p>{date(c.date)}</p><p className="text-xs tabular-nums text-slate-600">{c.in_time} → {c.out_time}</p></div> },
            { key: 'why', header: 'Reason', hideOnMobile: true, render: (c) => <span className="line-clamp-2 max-w-xs text-sm text-slate-600">{reasonLabel(c.reason)}</span> },
            {
              key: 's',
              header: 'Status',
              render: (c) => (
                <div>
                  <Badge tone={LEAVE_TONE[c.status]}>{c.status}</Badge>
                  {c.decider && <p className="mt-0.5 text-[11px] text-slate-500">by {c.decider.name}</p>}
                  {c.decision_note && <p className="text-[11px] text-slate-500">{c.decision_note}</p>}
                </div>
              ),
            },
            {
              key: 'act',
              header: '',
              className: 'text-right',
              render: (c) =>
                c.status === 'pending' && c.user_id !== user?.id ? (
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => setDeciding({ row: c, status: 'approved' })}>Approve</Button>
                    <Button size="sm" variant="ghost" className="text-red-600" icon={<X className="h-3.5 w-3.5" />} onClick={() => setDeciding({ row: c, status: 'rejected' })}>Reject</Button>
                  </div>
                ) : null,
            },
          ]}
        />
        <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
      </Card>
      {deciding && <DecideCorrection {...deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}

function DecideCorrection({ row, status, onClose }: { row: PunchCorrection; status: 'approved' | 'rejected'; onClose: () => void }) {
  const [note, setNote] = useState('');
  const m = useApiMutation(() => api.patch(`/hr/punch-corrections/${row.id}`, { status, note: note || null }), { invalidate: CORRECTION_KEYS, toastValidation: false, onSuccess: onClose });
  const approve = status === 'approved';
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`${approve ? 'Approve' : 'Reject'} ${row.user?.name}’s correction?`}
      description={`${date(row.date)}: ${row.in_time} to ${row.out_time}. ${approve ? 'These times will be used for the day.' : 'The day stays as punched.'} They will be notified.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={approve ? 'success' : 'danger'} loading={m.isPending} onClick={() => m.mutate(undefined)}>{approve ? 'Approve' : 'Reject'}</Button>
        </>
      }
    >
      <Field label={approve ? 'Note (optional)' : 'Reason'} required={!approve} error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status') ?? fieldError(m.error, 'date')}>
        <Textarea rows={2} value={note} maxLength={500} onChange={(ev) => setNote(ev.target.value)} />
      </Field>
    </Modal>
  );
}
