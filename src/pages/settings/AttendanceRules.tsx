import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CalendarOff, Clock, Hourglass, MapPin, TrendingUp } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { Card, Input, QueryState, Select, Toggle } from '@/components/ui';
import { ATTENDANCE_MASTERS, MasterData } from './MasterData';
import { SaveBar, SettingGroup, SettingRow, TimeSettingRow } from './settingsParts';

/** settings.attendance: where people may punch, and the pay rules payroll applies by itself. */
export interface AttendanceSettings {
  geofence: 'off' | 'flag' | 'enforce';
  geofence_technicians: boolean;
  require_location: boolean;
  auto_punch_out_at?: string | null;
  /** Every this many late days in a month cut late_cut_days of pay; 0 = off. */
  late_count?: number;
  late_cut_days?: number;
  /** Hours worked under which a working day counts as a half day / absent; null = off. */
  half_day_below?: number | null;
  absent_below?: number | null;
  overtime_pay?: boolean;
  overtime_rate?: number;
  /** Extra minutes a day needs before it counts as overtime. */
  overtime_after?: number;
  /** Overtime (and work on a day off) is paid only for days approved in Overtime approval. */
  overtime_approval?: boolean;
  /** allow | block punching in on weekly offs and holidays. */
  off_day_punch?: 'allow' | 'block';
  /** Technicians may punch in on days off even when it is blocked. */
  off_day_technicians?: boolean;
}

interface Data { settings: { attendance: AttendanceSettings; jobs?: { require_punch_in?: boolean } } }

/**
 * One place for attendance: shifts, holidays and leave types, the pay rules (late arrivals, short days,
 * overtime) and where staff may punch. Shown in Settings and in Workforce → Setup.
 */
export function AttendanceRules() {
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Envelope<Data>>('/settings').then((r) => r.data) });
  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {q.data && <RulesForm saved={q.data.settings.attendance} punchBeforeVisit={q.data.settings.jobs?.require_punch_in ?? true} />}
    </QueryState>
  );
}

const half = (n: number) => (n === 0.5 ? '½' : String(n));

function RulesForm({ saved, punchBeforeVisit }: { saved: AttendanceSettings; punchBeforeVisit: boolean }) {
  const [a, setA] = useState(saved);
  useEffect(() => setA(saved), [saved]);
  const set = (patch: Partial<AttendanceSettings>) => setA((x) => ({ ...x, ...patch }));
  const m = useApiMutation(() => api.put('/settings/preferences', { attendance: a }), { invalidate: [['settings'], ['hr'], ['lookups']], toastValidation: false });
  const e = (n: string) => fieldError(m.error, `attendance.${n}`);
  const dirty = JSON.stringify(a) !== JSON.stringify(saved);
  const lateOn = (a.late_count ?? 0) > 0;
  const cut = a.late_cut_days ?? 0.5;
  const rate = a.overtime_rate ?? 1;
  const cuts = Math.floor(7 / (a.late_count || 1));

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        Payroll applies these rules by itself when you create a month’s payroll. For a draft already made, open it and press <b>Recalculate</b>. Rules that are off change nothing.
      </div>

      <Card padded={false} title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-brand-700" /> Working hours, holidays & leave</span>}>
        <p className="border-b border-slate-100 px-5 py-2 text-xs text-slate-500">
          A shift is the working days and the hours, with a few grace minutes before someone counts as late. The other days are the weekly off. Choose a company default; a person can get their own shift or days in Workforce → Employees.
        </p>
        <div className="p-4">
          <MasterData only={ATTENDANCE_MASTERS} />
        </div>
      </Card>

      <SettingGroup icon={<Clock className="h-4 w-4" />} title="Late arrivals" desc="Late means punching in after the shift starts plus its grace minutes.">
        <SettingRow
          title="Cut pay for coming late"
          desc="Count each person’s late days in the month and cut part of a day’s pay for every few of them."
          checked={lateOn}
          onChange={(on) => set({ late_count: on ? 3 : 0, late_cut_days: cut })}
        />
        {lateOn && (
          <div className="py-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              Every
              <Input type="number" min={1} max={31} className="w-20" aria-label="Late days" value={a.late_count ?? 3} invalid={!!e('late_count')} onChange={(ev) => set({ late_count: Math.max(1, Number(ev.target.value) || 1) })} />
              late days cut
              <Select className="w-32" aria-label="Pay cut" value={String(cut)} onChange={(ev) => set({ late_cut_days: Number(ev.target.value) })}>
                <option value="0.5">½ day</option>
                <option value="1">1 day</option>
              </Select>
              of pay.
            </div>
            {e('late_count') && <p className="mt-1 text-xs text-red-600">{e('late_count')}</p>}
            <p className="mt-2 text-xs text-slate-500">
              Example: late on 7 days → {cuts} × {half(cut)} = {half(cuts * cut)} day’s pay cut. It shows on the payslip as its own line.
            </p>
          </div>
        )}
      </SettingGroup>

      <SettingGroup icon={<Hourglass className="h-4 w-4" />} title="Short days" desc="For a working day with a punch in and a punch out. Leave, holidays, weekly offs and days corrected by hand are never changed.">
        <HoursRow title="Count a short day as a half day" desc="Worked fewer hours than this: half a day’s pay." value={a.half_day_below} fallback={4} error={e('half_day_below')} onChange={(v) => set({ half_day_below: v })} />
        <HoursRow
          title="Count a very short day as absent"
          desc="Worked fewer hours than this: no pay for the day. Keep it lower than the half day."
          value={a.absent_below}
          fallback={2}
          error={e('absent_below')}
          onChange={(v) => set({ absent_below: v })}
        />
        <p className="py-3 text-xs text-slate-500">A day closed by the automatic punch out counts only up to the shift’s end and is never judged as short. Staff fix it with “Fix a punch” in My attendance &amp; pay.</p>
      </SettingGroup>

      <SettingGroup icon={<TrendingUp className="h-4 w-4" />} title="Overtime" desc="Time worked after the shift’s hours, and any time worked on a weekly off or holiday.">
        <SettingRow title="Pay overtime" desc="Added to the payslip as its own line. People without a shift get no overtime." checked={!!a.overtime_pay} onChange={(on) => set({ overtime_pay: on })} />
        {a.overtime_pay && (
          <div className="space-y-3 py-4 text-sm text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              Pay each extra hour at
              <Select className="w-48" aria-label="Overtime rate" value={String(rate)} onChange={(ev) => set({ overtime_rate: Number(ev.target.value) })}>
                <option value="1">the normal rate (1×)</option>
                <option value="1.5">1½ times (1.5×)</option>
                <option value="2">double (2×)</option>
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              Only on days with at least
              <Input type="number" min={0} max={240} className="w-20" aria-label="Minimum extra minutes" value={a.overtime_after ?? 30} invalid={!!e('overtime_after')} onChange={(ev) => set({ overtime_after: Math.max(0, Number(ev.target.value) || 0) })} />
              extra minutes.
            </div>
            {e('overtime_after') && <p className="text-xs text-red-600">{e('overtime_after')}</p>}
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600" checked={a.overtime_approval ?? true} onChange={(ev) => set({ overtime_approval: ev.target.checked })} />
              <span>
                <span className="font-medium text-slate-900">Pay only approved overtime</span>
                <span className="block text-xs text-slate-500">Each day’s overtime waits in Workforce → Overtime approval. Recommended: a forgotten punch out or a long day by mistake isn’t paid by itself.</span>
              </span>
            </label>
            <p className="text-xs text-slate-500">
              The normal hourly rate is a day’s pay divided by the shift’s hours. Example: ₹18,000 a month (30 days) and a 9-hour shift → ₹{Math.round((18000 / 30 / 9) * rate)} for each extra hour.
            </p>
          </div>
        )}
      </SettingGroup>

      <SettingGroup icon={<CalendarOff className="h-4 w-4" />} title="Days off" desc="Weekly offs come from each shift (or the person’s own days); holidays from the holiday list above.">
        <div className="flex items-start justify-between gap-6 py-4 first:pt-0">
          <div>
            <p className="text-sm font-medium text-slate-900">Punching in on a weekly off or holiday</p>
            <p className="mt-0.5 text-sm text-slate-500">When allowed, the hours worked wait for approval as overtime (if overtime is paid).</p>
          </div>
          <Select className="w-48 shrink-0" aria-label="Punching in on a day off" value={a.off_day_punch ?? 'allow'} onChange={(ev) => set({ off_day_punch: ev.target.value as 'allow' | 'block' })}>
            <option value="allow">Allow</option>
            <option value="block">Don’t allow</option>
          </Select>
        </div>
        {a.off_day_punch === 'block' && (
          <SettingRow
            title="Let technicians punch in anyway"
            desc="For emergency jobs on a Sunday or holiday: a technician must be punched in to start a job. Their hours still wait for your approval."
            checked={a.off_day_technicians ?? true}
            onChange={(v) => set({ off_day_technicians: v })}
          />
        )}
      </SettingGroup>

      <SettingGroup icon={<MapPin className="h-4 w-4" />} title="Punching in" desc="Where staff are allowed to punch in. Set each branch’s location in Settings → Master data → Branches.">
        <div className="flex items-start justify-between gap-6 py-4 first:pt-0">
          <div>
            <p className="text-sm font-medium text-slate-900">Punching away from the branch</p>
            <p className="mt-0.5 text-sm text-slate-500">Allow it, allow it but mark it, or don’t allow it.</p>
          </div>
          <Select className="w-48 shrink-0" aria-label="Punching away from the branch" value={a.geofence ?? 'off'} onChange={(ev) => set({ geofence: ev.target.value as AttendanceSettings['geofence'] })}>
            <option value="off">Allow</option>
            <option value="flag">Allow, but mark it</option>
            <option value="enforce">Don’t allow</option>
          </Select>
        </div>
        <SettingRow
          title="Same rule for technicians"
          desc="Technicians usually start from customer sites, so they are free to punch anywhere unless you turn this on."
          checked={!!a.geofence_technicians}
          onChange={(v) => set({ geofence_technicians: v })}
        />
        <SettingRow title="Location must be switched on" desc="Don’t accept a punch if the phone or browser doesn’t share its location." checked={!!a.require_location} onChange={(v) => set({ require_location: v })} />
        <TimeSettingRow
          title="Punch out anyone who forgot"
          desc="Anyone still punched in at this time is punched out, recorded at this time and marked “auto”. They get a notification, and you can correct the day in the register."
          value={a.auto_punch_out_at}
          fallback="21:00"
          error={e('auto_punch_out_at')}
          onChange={(v) => set({ auto_punch_out_at: v })}
        />
        <details className="group py-4 last:pb-0">
          <summary className="cursor-pointer list-none text-sm font-medium text-brand-700 hover:underline">What this means for your staff ›</summary>
          <PunchRules attendance={a} punchBeforeVisit={punchBeforeVisit} />
        </details>
      </SettingGroup>

      <SaveBar dirty={dirty} saving={m.isPending} onSave={() => m.mutate(undefined)} onDiscard={() => setA(saved)} />
    </div>
  );
}

/** A switch that, when on, takes a number of hours. Off saves null. */
function HoursRow({ title, desc, value, fallback, error, onChange }: { title: string; desc: string; value: number | null | undefined; fallback: number; error?: string; onChange: (v: number | null) => void }) {
  const on = value != null;
  return (
    <div className="flex items-start justify-between gap-6 py-4 first:pt-0">
      <div>
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="mt-0.5 text-sm text-slate-500">{desc}</p>
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {on && (
          <span className="flex items-center gap-1.5 text-sm text-slate-600">
            <Input type="number" min={0.5} max={23.5} step={0.5} className="w-20" aria-label={`${title} hours`} value={value} invalid={!!error} onChange={(ev) => onChange(Number(ev.target.value) || fallback)} />
            hours
          </span>
        )}
        <Toggle checked={on} onChange={(v) => onChange(v ? fallback : null)} label={title} />
      </div>
    </div>
  );
}

/** Plain-language result of the attendance settings above, for office staff and for technicians. */
function PunchRules({ attendance, punchBeforeVisit }: { attendance: AttendanceSettings; punchBeforeVisit: boolean }) {
  const mode = attendance?.geofence ?? 'off';
  const where = (applies: boolean) =>
    !applies || mode === 'off'
      ? 'from anywhere. Their location is saved with the punch so you can see it in Workforce → Today.'
      : mode === 'flag'
        ? 'from anywhere, but punches outside their branch radius are marked with an amber “outside” chip in Workforce → Today.'
        : 'only within their branch radius. The app shows how far away they are and refuses the punch outside it.';
  const location = attendance?.require_location || mode === 'enforce' ? ' Location (GPS) must be on.' : '';
  return (
    <div className="mt-2 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
      <p className="mb-2 font-medium text-slate-900">How punching works with these settings</p>
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          <b>Office staff</b> punch in {where(true)}
          {location}
        </li>
        <li>
          <b>Technicians</b> punch in {where(!!attendance?.geofence_technicians)}
          {attendance?.geofence_technicians ? location : attendance?.require_location ? ' Location (GPS) must be on.' : ''}
          {punchBeforeVisit ? ' They must be punched in before they can start a service.' : ''}
        </li>
        <li>The geofence only applies to branches that have a location and radius set in Master data → Branches.</li>
      </ul>
    </div>
  );
}