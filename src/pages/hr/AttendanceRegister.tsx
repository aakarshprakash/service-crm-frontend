import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, FileBarChart } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { STAFF_ROLES, type AttendanceSummary, type DayStatus } from '@/lib/types';
import { Button, Card, EmptyState, FilterBar, PageHeader, QueryState, Select } from '@/components/ui';
import { AdjustDialog, STATUS_STYLE, hours, monthName, num, thisMonth } from './hrParts';

interface Cell { code: string; status: DayStatus; in: string | null; out: string | null; minutes: number; outside: boolean; adjusted: boolean; note: string | null; late_minutes?: number; early_minutes?: number; extra_minutes?: number; short_day?: boolean; corrected?: boolean; auto_out?: boolean }
interface Register { month: string; dates: string[]; rows: { user: { id: number; name: string; role: string; branch: string | null }; days: Record<string, Cell>; summary: AttendanceSummary }[] }

/** Monthly attendance register: one row per staff member, one column per day. */
export default function AttendanceRegister() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const [params] = useSearchParams();
  const asked = params.get('month') ?? '';
  const [month, setMonth] = useState(/^\d{4}-\d{2}$/.test(asked) ? asked : thisMonth());
  const [role, setRole] = useState('');
  // Codes fit a whole month on screen; times show each day's first punch in and last punch out. Remembered per browser.
  const [view, setView] = useState<'codes' | 'times'>(() => (localStorage.getItem(VIEW_KEY) === 'times' ? 'times' : 'codes'));
  const pickView = (v: 'codes' | 'times') => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };
  const times = view === 'times';
  const [adjust, setAdjust] = useState<{ user: { id: number; name: string }; day: string; status: DayStatus } | null>(null);
  const q = useQuery({ queryKey: ['hr', 'register', month, role], queryFn: () => api.get<Envelope<Register>>('/hr/attendance/register', { month, role }).then((r) => r.data) });
  const r = q.data;
  const step = (n: number) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  return (
    <>
      <PageHeader
        title="Attendance register"
        description="Everyone’s month at a glance. Point at a day for the details, click it to correct it."
        actions={
          <Link to="/reports?report=attendance">
            <Button variant="secondary" icon={<FileBarChart className="h-4 w-4" />}>
              Export
            </Button>
          </Link>
        }
      />
      <Card padded={false}>
        <FilterBar>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" aria-label="Previous month" onClick={() => step(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="w-36 text-center text-sm font-semibold">{monthName(month)}</span>
            <Button variant="ghost" size="sm" aria-label="Next month" onClick={() => step(1)} disabled={month >= thisMonth()}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="group" aria-label="Show">
            {(['codes', 'times'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => pickView(v)}
                className={cn('rounded-md px-3 py-1 text-sm font-medium', view === v ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:text-slate-800')}
              >
                {v === 'codes' ? 'Status codes' : 'In & out times'}
              </button>
            ))}
          </div>
          <Select value={role} onChange={(e) => setRole(e.target.value)} className="sm:w-44" aria-label="Role">
            <option value="">All roles</option>
            {STAFF_ROLES.map((x) => (
              <option key={x} value={x}>
                {t(`role.${x}`)}
              </option>
            ))}
          </Select>
        </FilterBar>
        <Legend />
        <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
          {r && !r.rows.length && <EmptyState title="No active staff" />}
          {r && r.rows.length > 0 && (
            <div className={cn('overflow-x-auto', q.isFetching && 'opacity-60')}>
              <table className="min-w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="sticky left-0 z-10 min-w-[11rem] border-b border-slate-200 bg-slate-50 px-3 py-2 text-left font-semibold text-slate-600">Staff</th>
                    {r.dates.map((d) => {
                      const day = new Date(d + 'T00:00:00');
                      return (
                        <th key={d} className={cn(times ? 'min-w-[3.3rem]' : 'min-w-[2.1rem]', 'border-b border-slate-200 px-0.5 py-2 text-center font-medium', day.getDay() === 0 ? 'text-red-500' : 'text-slate-500')}>
                          {day.getDate()}
                          <span className="block text-[10px] font-normal">{day.toLocaleDateString('en-IN', { weekday: 'narrow' })}</span>
                        </th>
                      );
                    })}
                    {['P', 'L', 'LOP', 'A', 'Late', 'Hours', 'Extra'].map((h) => (
                      <th key={h} className="border-b border-l border-slate-200 px-2 py-2 text-right font-semibold text-slate-600">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((row) => (
                    <tr key={row.user.id} className="hover:bg-slate-50/60">
                      <td className="sticky left-0 z-10 border-b border-slate-100 bg-white px-3 py-1.5">
                        <p className="font-medium text-slate-900">{row.user.name}</p>
                        <p className="text-[11px] text-slate-500">{t(`role.${row.user.role}`)}</p>
                      </td>
                      {r.dates.map((d) => {
                        const c = row.days[d]!;
                        const style = STATUS_STYLE[c.status];
                        const tip = [style.label, c.in && `In ${c.in}`, c.out && `Out ${c.out}`, c.minutes ? hours(c.minutes) : null, c.late_minutes ? `${hours(c.late_minutes)} late` : null, c.early_minutes ? `Left ${hours(c.early_minutes)} early` : null, c.extra_minutes ? `${hours(c.extra_minutes)} extra` : null, c.short_day && 'Short day: counted by your attendance rules', c.auto_out && 'Forgot to punch out: counted to shift end until corrected', c.corrected && 'Times from an approved punch correction', c.outside && 'Punched outside geofence', c.note, c.adjusted && '(manual)'].filter(Boolean).join(' · ');
                        const editable = can('hr.manage') && c.status !== 'future' && c.status !== 'not_joined';
                        return (
                          <td key={d} className="border-b border-slate-100 p-0.5 text-center">
                            <button
                              type="button"
                              title={tip}
                              disabled={!editable}
                              onClick={() => setAdjust({ user: row.user, day: d, status: c.status })}
                              className={cn('relative w-full rounded text-[10px] font-semibold', times ? 'h-9' : 'h-7', style.cell, editable && 'hover:ring-2 hover:ring-brand-400', c.adjusted && 'underline decoration-dotted')}
                            >
                              {times && c.in ? (
                                <span className="block leading-tight tabular-nums">
                                  {c.in}
                                  <span className="block font-normal">{c.out ?? '–'}</span>
                                </span>
                              ) : (
                                c.code
                              )}
                              {c.outside && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />}
                              {(!!c.late_minutes || !!c.early_minutes) && <span className="absolute left-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-red-500" />}
                              {c.auto_out && <span className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-violet-500" />}
                              {c.corrected && <span className="absolute bottom-0.5 left-0.5 h-1.5 w-1.5 rounded-full bg-sky-500" />}
                            </button>
                          </td>
                        );
                      })}
                      <td className="border-b border-l border-slate-100 px-2 text-right tabular-nums font-medium">{num(row.summary.present)}</td>
                      <td className="border-b border-slate-100 px-2 text-right tabular-nums">{num(row.summary.paid_leave)}</td>
                      <td className="border-b border-slate-100 px-2 text-right tabular-nums">{num(row.summary.unpaid_leave)}</td>
                      <td className={cn('border-b border-slate-100 px-2 text-right tabular-nums', row.summary.absent > 0 && 'text-red-700')}>{num(row.summary.absent)}</td>
                      <td className={cn('border-b border-slate-100 px-2 text-right tabular-nums', !!row.summary.late_days && 'text-amber-700')}>{row.summary.late_days ?? 0}</td>
                      <td className="border-b border-slate-100 px-2 text-right tabular-nums text-slate-600">{hours(row.summary.minutes)}</td>
                      <td className={cn('border-b border-slate-100 px-2 text-right tabular-nums', row.summary.extra_minutes ? 'text-emerald-700' : 'text-slate-400')}>{hours(row.summary.extra_minutes ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </Card>
      {adjust && <AdjustDialog user={adjust.user} day={adjust.day} current={adjust.status} onClose={() => setAdjust(null)} />}
    </>
  );
}

const VIEW_KEY = 'servon.register.view';

/** What the colours and codes mean, shown above the register instead of a sentence to decode. */
function Legend() {
  const items: [DayStatus, string][] = [['present', 'P'], ['half_day', 'HD'], ['leave', 'L'], ['unpaid_leave', 'LOP'], ['absent', 'A'], ['holiday', 'H'], ['weekly_off', 'WO']];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-100 px-5 py-2 text-xs text-slate-600">
      {items.map(([status, code]) => (
        <span key={status} className="flex items-center gap-1.5">
          <span className={cn('rounded px-1 text-[10px] font-semibold', STATUS_STYLE[status].cell)}>{code}</span>
          {STATUS_STYLE[status].label}
        </span>
      ))}
      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-red-500" /> Late or left early</span>
      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Punched outside geofence</span>
      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-violet-500" /> Forgot to punch out (needs a correction)</span>
      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-sky-500" /> Punch correction approved</span>
      <span className="flex items-center gap-1.5"><span className="underline decoration-dotted">P</span> Corrected by hand</span>
    </div>
  );
}
