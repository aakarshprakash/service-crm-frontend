import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, MapPinOff, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useLookups } from '@/lib/hooks';
import { date, minuteOfDay, time, today } from '@/lib/format';
import { cn } from '@/lib/utils';
import { STAFF_ROLES, type AttendanceDay, type DayStatus } from '@/lib/types';
import { Badge, Button, Card, DataTable, EmptyState, FilterBar, Input, PageHeader, SearchInput, Select, StatCard } from '@/components/ui';
import { AdjustDialog, DayPill, hours } from './hrParts';

interface Punch { id: number; type: 'in' | 'out'; lat: number | null; lng: number | null; accuracy: number | null; distance_m: number | null; within_fence: boolean | null; source: string | null; created_at: string }
interface Row { user: { id: number; name: string; role: string; branch: string | null; punch_status: 'in' | 'out' }; day: AttendanceDay; punches: Punch[] }

type Filter = 'all' | 'present' | 'late' | 'duty' | 'leave' | 'absent' | 'outside';

const MATCH: Record<Exclude<Filter, 'all'>, (r: Row, isToday: boolean) => boolean> = {
  present: (r) => r.day.status === 'present' || r.day.status === 'half_day',
  late: (r) => !!r.day.late_minutes,
  duty: (r, isToday) => isToday && r.user.punch_status === 'in',
  leave: (r) => r.day.status === 'leave' || r.day.status === 'unpaid_leave',
  absent: (r) => r.day.status === 'absent',
  outside: (r) => r.day.outside,
};

const toMin = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Who's in today: every active staff member's status, a picture of their day, punch times and where they punched from. */
export default function HrToday() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const { data: lookups } = useLookups();
  const [day, setDay] = useState(today());
  const [role, setRole] = useState('');
  const [branch, setBranch] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adjusting, setAdjusting] = useState<Row | null>(null);
  const q = useQuery({
    queryKey: ['hr', 'daily', day, role, branch],
    queryFn: () => api.get<Envelope<Row[]>>('/hr/attendance/daily', { date: day, role, branch_id: branch }),
    refetchInterval: day === today() ? 60_000 : false,
  });
  const isToday = day === today();
  const all = q.data?.data;
  const count = (f: Exclude<Filter, 'all'>) => (all ? all.filter((r) => MATCH[f](r, isToday)).length : '–');
  const rows = useMemo(
    () => all?.filter((r) => (filter === 'all' || MATCH[filter](r, isToday)) && r.user.name.toLowerCase().includes(search.trim().toLowerCase())),
    [all, filter, isToday, search],
  );
  const span = useMemo(() => daySpan(all ?? [], isToday), [all, isToday]);
  // A second click on the box that is on shows everyone again.
  const box = (f: Exclude<Filter, 'all'>, label: string, tone: 'green' | 'amber' | 'blue' | 'violet' | 'red' | 'slate', hint?: string) => (
    <div className={cn('rounded-xl', filter === f && 'ring-2 ring-brand-500 ring-offset-2')}>
      <StatCard label={label} value={count(f)} tone={tone} hint={hint} onClick={() => setFilter(filter === f ? 'all' : f)} />
    </div>
  );

  return (
    <>
      <PageHeader title="Who's in today" description={`Staff status for ${date(day)}, from punches, approved leave and holidays. Click a box to see only those people.`} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        {box('present', 'Present', 'green', all ? `of ${all.length} staff` : undefined)}
        {box('late', 'Late', count('late') ? 'amber' : 'slate')}
        {box('duty', 'On duty now', 'blue', isToday ? undefined : 'Today only')}
        {box('leave', 'On leave', 'violet')}
        {box('absent', isToday ? 'Not punched in' : 'Absent', count('absent') ? 'red' : 'slate', isToday ? 'So far today' : undefined)}
        {box('outside', 'Punched outside geofence', count('outside') ? 'amber' : 'slate')}
      </div>
      <Card padded={false}>
        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder="Search staff" className="sm:w-56" />
          <Input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} className="sm:w-44" aria-label="Date" />
          <Select value={role} onChange={(e) => setRole(e.target.value)} className="sm:w-44" aria-label="Role">
            <option value="">All roles</option>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </Select>
          {(lookups?.branches.length ?? 0) > 1 && (
            <Select value={branch} onChange={(e) => setBranch(e.target.value)} className="sm:w-44" aria-label="Branch">
              <option value="">All branches</option>
              {lookups?.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          {filter !== 'all' && (
            <Button variant="ghost" size="sm" onClick={() => setFilter('all')}>
              Show everyone
            </Button>
          )}
        </FilterBar>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 px-5 py-2 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-sm bg-slate-200" /> Shift hours</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-sm bg-emerald-500" /> On duty</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-5 rounded-sm bg-amber-400" /> No punch out</span>
          {isToday && <span className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-red-500" /> Now</span>}
        </p>
        <DataTable
          rows={rows?.map((r) => ({ ...r, id: r.user.id }))}
          loading={q.isFetching}
          empty={<EmptyState title={all?.length ? 'Nobody matches' : 'No active staff'} />}
          columns={[
            {
              key: 'name',
              header: 'Staff',
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">
                    {r.user.name} {r.user.punch_status === 'in' && isToday && <Badge tone="green" dot>On duty</Badge>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t(`role.${r.user.role}`)}
                    {r.user.branch && ` · ${r.user.branch}`}
                  </p>
                  <LastPunch punches={r.punches} isToday={isToday} />
                </div>
              ),
            },
            {
              key: 's',
              header: 'Status',
              render: (r) => (
                <div className="space-y-0.5">
                  {isToday && r.day.status === 'absent' ? <Badge tone="slate">Not punched in</Badge> : <DayPill status={r.day.status as DayStatus} />}
                  {(r.day.leave_type || r.day.holiday || r.day.note) && <p className="text-xs text-slate-500">{r.day.leave_type ?? r.day.holiday ?? r.day.note}</p>}
                  {r.day.short_day && <p className="text-[11px] text-amber-700">Short day ({hours(r.day.minutes)})</p>}
                  {r.day.adjusted && <p className="text-[11px] text-slate-400">manual entry</p>}
                </div>
              ),
            },
            {
              key: 'line',
              header: span ? <Scale span={span} /> : 'Day',
              hideOnMobile: true,
              className: 'min-w-[14rem]',
              render: (r) => (
                <div>
                  {span && <DayLine row={r} span={span} isToday={isToday} />}
                  <p className="mt-1 whitespace-nowrap text-[11px] text-slate-500">{r.day.shift ? `${r.day.shift.name} · ${r.day.shift.start}–${r.day.shift.end}` : 'No shift set'}</p>
                </div>
              ),
            },
            {
              key: 'in',
              header: 'In',
              render: (r) => (
                <div className="space-y-0.5">
                  <p className="tabular-nums">{r.day.in ?? '—'}</p>
                  {!!r.day.late_minutes && <Badge tone="amber">{hours(r.day.late_minutes)} late</Badge>}
                </div>
              ),
            },
            {
              key: 'out',
              header: 'Out',
              render: (r) => (
                <div className="space-y-0.5">
                  <p className="tabular-nums">{r.day.out ?? '—'}</p>
                  {!!r.day.early_minutes && <Badge tone="amber">{hours(r.day.early_minutes)} early</Badge>}
                </div>
              ),
            },
            {
              key: 'h',
              header: 'Hours',
              hideOnMobile: true,
              render: (r) => (
                <div className="space-y-0.5">
                  <p className="tabular-nums">{hours(r.day.minutes)}</p>
                  {!!r.day.extra_minutes && <p className="text-xs text-emerald-700">+{hours(r.day.extra_minutes)} extra</p>}
                </div>
              ),
            },
            {
              key: 'loc',
              header: 'Punch locations',
              hideOnMobile: true,
              render: (r) =>
                r.punches.length ? (
                  <div className="flex flex-wrap gap-1">
                    {r.punches.map((p) => (
                      <PunchChip key={p.id} p={p} />
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-300">—</span>
                ),
            },
            ...(can('hr.manage')
              ? [
                  {
                    key: 'adj',
                    header: '',
                    className: 'w-10',
                    render: (r: Row) => (
                      <Button size="sm" variant="ghost" aria-label="Correct attendance" title="Correct this day" onClick={() => setAdjusting(r)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </Card>
      {adjusting && <AdjustDialog user={adjusting.user} day={day} current={adjusting.day.status as DayStatus} onClose={() => setAdjusting(null)} />}
    </>
  );
}

/** The hours the timelines show, the same for every row so they line up: whole hours around all shifts, punches and now. */
function daySpan(rows: Row[], isToday: boolean): [number, number] | null {
  const marks: number[] = [];
  for (const r of rows) {
    if (r.day.shift) marks.push(toMin(r.day.shift.start), toMin(r.day.shift.end));
    for (const p of r.punches) marks.push(minuteOfDay(p.created_at));
  }
  if (!marks.length) return null;
  if (isToday) marks.push(minuteOfDay(new Date()));
  const from = Math.max(0, (Math.floor(Math.min(...marks) / 60) - 1) * 60);
  const to = Math.min(1440, (Math.ceil(Math.max(...marks) / 60) + 1) * 60);
  return [from, Math.max(to, from + 360)];
}

/** Hour labels above the timelines. */
function Scale({ span: [from, to] }: { span: [number, number] }) {
  const step = to - from > 720 ? 180 : 120;
  const ticks = [];
  for (let m = Math.ceil(from / step) * step; m <= to; m += step) ticks.push(m);
  return (
    <span className="relative block h-4 font-normal normal-case">
      {ticks.map((m) => (
        <span key={m} className="absolute -translate-x-1/2 text-[10px] tabular-nums text-slate-400" style={{ left: `${((m - from) / (to - from)) * 100}%` }}>
          {String(m / 60).padStart(2, '0')}:00
        </span>
      ))}
    </span>
  );
}

/** One person's day as a bar: the shift in grey, time on duty in green, a missing punch out in amber, and now in red. */
function DayLine({ row, span: [from, to], isToday }: { row: Row; span: [number, number]; isToday: boolean }) {
  const pct = (m: number) => `${((Math.min(Math.max(m, from), to) - from) / (to - from)) * 100}%`;
  const width = (a: number, b: number) => `${(Math.max(0, Math.min(b, to) - Math.max(a, from)) / (to - from)) * 100}%`;
  const now = minuteOfDay(new Date());
  const pieces: { a: number; b: number; open: boolean; title: string }[] = [];
  let opened: Punch | null = null;
  for (const p of row.punches) {
    if (p.type === 'in') opened ??= p;
    else if (opened) {
      pieces.push({ a: minuteOfDay(opened.created_at), b: minuteOfDay(p.created_at), open: false, title: `${time(opened.created_at)} – ${time(p.created_at)}` });
      opened = null;
    }
  }
  if (opened) {
    const a = minuteOfDay(opened.created_at);
    // Still on duty today; on an earlier day the punch out never came.
    pieces.push(isToday ? { a, b: now, open: false, title: `${time(opened.created_at)} – now` } : { a, b: a + 30, open: true, title: `In ${time(opened.created_at)}, no punch out` });
  }
  const shift = row.day.shift ? [toMin(row.day.shift.start), toMin(row.day.shift.end)] as const : null;
  return (
    <div className="relative h-3 overflow-hidden rounded-full bg-slate-50 ring-1 ring-inset ring-slate-200" title={pieces.map((x) => x.title).join(' · ') || 'No punches'}>
      {shift && <span className="absolute inset-y-0 bg-slate-200" style={{ left: pct(shift[0]), width: width(shift[0], shift[1]) }} />}
      {pieces.map((x, i) => (
        <span key={i} className={cn('absolute inset-y-0.5 rounded-full', x.open ? 'bg-amber-400' : 'bg-emerald-500')} style={{ left: pct(x.a), width: `max(3px, ${width(x.a, x.b)})` }} />
      ))}
      {isToday && now > from && now < to && <span className="absolute inset-y-0 w-0.5 bg-red-500" style={{ left: pct(now) }} />}
    </div>
  );
}

/** Where someone stands right now, from their last punch. */
function LastPunch({ punches, isToday }: { punches: Punch[]; isToday: boolean }) {
  const last = punches[punches.length - 1];
  if (!last || !isToday) return null;
  const firstIn = punches.find((p) => p.type === 'in');
  return last.type === 'in' ? (
    <p className="text-[11px] text-emerald-700">On duty since {time(firstIn?.created_at ?? last.created_at)}</p>
  ) : (
    <p className="text-[11px] text-slate-500">Punched out at {time(last.created_at)}</p>
  );
}

function PunchChip({ p }: { p: Punch }) {
  const label = `${p.type === 'in' ? 'In' : 'Out'} ${time(p.created_at)}`;
  const title = [p.distance_m != null ? `${p.distance_m} m from branch` : null, p.accuracy ? `±${p.accuracy} m` : null, p.source].filter(Boolean).join(' · ');
  const cls = p.within_fence === false ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-slate-50 text-slate-600 ring-slate-200';
  const inner = (
    <>
      {p.lat != null ? <MapPin className="h-3 w-3" /> : <MapPinOff className="h-3 w-3" />}
      {label}
      {p.within_fence === false && ' · outside'}
    </>
  );
  return p.lat != null ? (
    <a href={`https://www.google.com/maps?q=${p.lat},${p.lng}`} target="_blank" rel="noopener noreferrer" title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ring-1 ring-inset hover:underline ${cls}`}>
      {inner}
    </a>
  ) : (
    <span title="No location shared" className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ring-1 ring-inset ${cls}`}>
      {inner}
    </span>
  );
}
