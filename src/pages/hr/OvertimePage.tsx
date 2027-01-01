import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useApiMutation } from '@/lib/hooks';
import { date } from '@/lib/format';
import { Badge, Button, Card, DataTable, EmptyState, FilterBar, Input, PageHeader, Select } from '@/components/ui';
import { hours, thisMonth } from './hrParts';

interface OvertimeDay {
  user: { id: number; name: string; role: string };
  date: string;
  off_day: boolean;
  holiday: string | null;
  in: string | null;
  out: string | null;
  shift: { name: string; start: string; end: string } | null;
  extra_minutes: number;
  corrected: boolean;
  status: 'waiting' | 'approved' | 'rejected';
  approved_minutes: number | null;
  decided_by: string | null;
}

const TONE = { waiting: 'amber', approved: 'green', rejected: 'red' } as const;

/** Extra hours and work on days off, found in the punches: approve what should be paid as overtime. */
export default function OvertimePage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(thisMonth());
  const [show, setShow] = useState<'waiting' | 'all'>('waiting');
  const q = useQuery({ queryKey: ['hr-overtime', month], queryFn: () => api.get<Envelope<{ days: OvertimeDay[] }>>('/hr/overtime', { month }).then((r) => r.data) });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Envelope<{ settings: { attendance?: { overtime_pay?: boolean; overtime_approval?: boolean } } }>>('/settings').then((r) => r.data) });
  const rules = settings.data?.settings.attendance;
  const decide = useApiMutation(
    ({ days, status }: { days: OvertimeDay[]; status: 'approved' | 'rejected' }) => api.post('/hr/overtime/decide', { status, days: days.map((d) => ({ user_id: d.user.id, date: d.date })) }),
    { invalidate: [['hr-overtime'], ['attendance-waiting'], ['payroll']] },
  );
  const all = q.data?.days ?? [];
  const mine = (d: OvertimeDay) => d.user.id === user?.id;
  const waiting = all.filter((d) => d.status === 'waiting' && !mine(d));
  const rows = (show === 'waiting' ? all.filter((d) => d.status === 'waiting') : all).map((d) => ({ ...d, id: `${d.user.id}-${d.date}` }));

  return (
    <>
      <PageHeader
        title="Overtime approval"
        description="Time after the shift ends, and any work on a weekly off or holiday, is listed here from the punches. Payroll pays overtime only for approved days."
        actions={
          waiting.length > 0 && (
            <Button variant="success" icon={<Check className="h-4 w-4" />} loading={decide.isPending} onClick={() => decide.mutate({ days: waiting, status: 'approved' })}>
              Approve all {waiting.length} waiting
            </Button>
          )
        }
      />
      {rules && (!rules.overtime_pay || rules.overtime_approval === false) && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {!rules.overtime_pay ? 'Overtime pay is off, so approving here records the decision but adds nothing to payslips.' : 'Overtime is paid without approval right now, so these decisions don’t change pay.'}{' '}
          <Link to="/hr/rules" className="font-medium underline">Change in Attendance &amp; pay rules</Link>
        </p>
      )}
      <Card padded={false}>
        <FilterBar>
          <Input type="month" value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value)} className="sm:w-44" aria-label="Month" />
          <Select value={show} onChange={(e) => setShow(e.target.value as 'waiting' | 'all')} className="sm:w-48" aria-label="Show">
            <option value="waiting">Waiting ({all.filter((d) => d.status === 'waiting').length})</option>
            <option value="all">All days ({all.length})</option>
          </Select>
        </FilterBar>
        <DataTable
          rows={rows}
          loading={q.isFetching}
          empty={<EmptyState title={show === 'waiting' ? 'Nothing waiting' : 'No overtime this month'} message="Days when someone stays past their shift, or punches on a day off, appear here." />}
          columns={[
            { key: 'who', header: 'Staff', render: (d) => <span className="font-medium text-slate-900">{d.user.name}</span> },
            {
              key: 'day',
              header: 'Day',
              render: (d) => (
                <div>
                  <p>{date(d.date)}</p>
                  {d.off_day && <Badge tone="blue">{d.holiday ? `Holiday: ${d.holiday}` : 'Weekly off'}</Badge>}
                </div>
              ),
            },
            {
              key: 'times',
              header: 'Punched',
              hideOnMobile: true,
              render: (d) => (
                <div className="text-sm tabular-nums">
                  <p>{d.in ?? '—'} → {d.out ?? '—'}{d.corrected && <span className="ml-1 text-xs text-slate-500">(corrected)</span>}</p>
                  {d.shift && !d.off_day && <p className="text-xs text-slate-500">Shift ends {d.shift.end}</p>}
                </div>
              ),
            },
            { key: 'extra', header: 'Overtime', className: 'tabular-nums font-medium', render: (d) => hours(d.extra_minutes) },
            {
              key: 's',
              header: 'Status',
              render: (d) => (
                <div>
                  <Badge tone={TONE[d.status]}>{d.status}</Badge>
                  {d.decided_by && <p className="mt-0.5 text-[11px] text-slate-500">by {d.decided_by}</p>}
                </div>
              ),
            },
            {
              key: 'act',
              header: '',
              className: 'text-right',
              render: (d) =>
                mine(d) ? (
                  <span className="text-xs text-slate-400">Someone else approves yours</span>
                ) : (
                  <div className="flex justify-end gap-1">
                    {d.status !== 'approved' && (
                      <Button size="sm" variant="success" icon={<Check className="h-3.5 w-3.5" />} onClick={() => decide.mutate({ days: [d], status: 'approved' })}>Approve</Button>
                    )}
                    {d.status !== 'rejected' && (
                      <Button size="sm" variant="ghost" className="text-red-600" icon={<X className="h-3.5 w-3.5" />} onClick={() => decide.mutate({ days: [d], status: 'rejected' })}>Reject</Button>
                    )}
                  </div>
                ),
            },
          ]}
        />
      </Card>
    </>
  );
}

/** Before (or while) a month's payroll is a draft: corrections and overtime still waiting, with links to deal with them. */
export function AttendanceWaiting({ month, after }: { month: string; after: string }) {
  const q = useQuery({ queryKey: ['attendance-waiting', month], queryFn: () => api.get<Envelope<{ corrections: number; overtime: number }>>('/hr/attendance-waiting', { month }).then((r) => r.data) });
  const w = q.data;
  if (!w || (!w.corrections && !w.overtime)) return null;
  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-medium">Still waiting for a decision</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {w.corrections > 0 && <li><Link to="/hr/corrections" className="underline">{w.corrections} punch correction{w.corrections === 1 ? '' : 's'}</Link></li>}
        {w.overtime > 0 && <li><Link to="/hr/overtime" className="underline">{w.overtime} day{w.overtime === 1 ? '' : 's'} of overtime</Link> in this month</li>}
      </ul>
      <p className="mt-1 text-xs">{after}</p>
    </div>
  );
}
