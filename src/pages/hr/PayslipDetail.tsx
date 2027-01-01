import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Plus, Trash2, UserMinus } from 'lucide-react';
import { api, download, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, toMajor, toMinor } from '@/lib/format';
import type { PayrollRun, Payslip } from '@/lib/types';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, PageHeader, QueryState, Select, toast } from '@/components/ui';
import { decimal } from './employeeParts';
import { monthName, num } from './hrParts';
import { RUN_TONE } from './PayrollPage';

/** One payslip of a payroll: how it is worked out, and this month's extras and cuts while it is a draft. */
export default function PayslipDetail() {
  const { id, slipId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['payroll', id], queryFn: () => api.get<Envelope<PayrollRun>>(`/hr/payroll/${id}`).then((r) => r.data) });
  const [leaving, setLeaving] = useState(false);
  const run = q.data;
  const slips = run?.payslips ?? [];
  const at = slips.findIndex((p) => String(p.id) === slipId);
  const slip = slips[at];
  const go = (p?: Payslip) => p && navigate(`/hr/payroll/${id}/payslips/${p.id}`, { replace: true });
  const out = useApiMutation(() => api.post<Envelope<PayrollRun>>(`/hr/payroll/${id}/leave-out`, { user_id: slip?.user_id, out: true }), {
    onSuccess: (r) => {
      qc.setQueryData(['payroll', id], r.data);
      navigate(`/hr/payroll/${id}`);
    },
  });

  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {run && !slip && <EmptyState title="This payslip is not on the payroll" action={<Link to={`/hr/payroll/${id}`} className="text-brand-700 hover:underline">Back to the payroll</Link>} />}
      {run && slip && (
        <>
          <PageHeader
            back={
              <Link to={`/hr/payroll/${id}`} className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
                <ArrowLeft className="h-4 w-4" /> Payroll · {monthName(run.month)}
              </Link>
            }
            title={
              <span className="flex flex-wrap items-center gap-3">
                {slip.user?.name} <Badge tone={RUN_TONE[run.status]}>{run.status}</Badge> {slip.last_salary && <Badge tone="amber">Last salary</Badge>}
              </span>
            }
            description={
              <>
                {[slip.employee_code, slip.designation].filter(Boolean).join(' · ')}{' '}
                <Link to={`/hr/employees/${slip.user_id}?tab=salary`} className="text-brand-700 hover:underline">
                  Open employee
                </Link>
              </>
            }
            actions={
              <>
                <div className="flex items-center gap-1 text-sm text-slate-600">
                  <Button variant="ghost" size="sm" aria-label="Previous employee" disabled={at <= 0} onClick={() => go(slips[at - 1])}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="tabular-nums">
                    {at + 1} of {slips.length}
                  </span>
                  <Button variant="ghost" size="sm" aria-label="Next employee" disabled={at >= slips.length - 1} onClick={() => go(slips[at + 1])}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
                <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => download(`/hr/payslips/${slip.id}/pdf`, `payslip-${run.month}.pdf`).catch((err) => toast.error(err.message))}>
                  PDF
                </Button>
              </>
            }
          />
          <div className="grid gap-6 lg:grid-cols-5">
            <div className="space-y-6 lg:col-span-3">
              {run.status === 'draft' && <Adjust key={`${slip.id}-${slip.net_pay}-${slip.advance_recovery}`} runId={run.id} slip={slip} />}
              <Card title="Attendance">
                <dl className="grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
                  {(
                    [
                      ['Days in month', slip.days_in_month],
                      ['Present', slip.present_days],
                      ['Paid leave', slip.paid_leave_days],
                      ['Weekly offs', slip.weekly_offs],
                      ['Holidays', slip.holidays],
                      ['Absent or unpaid', slip.absent_days + slip.unpaid_leave_days],
                    ] as const
                  ).map(([l, v]) => (
                    <div key={l} className="rounded-lg bg-slate-50 p-2">
                      <dt className="text-xs text-slate-500">{l}</dt>
                      <dd className="font-semibold tabular-nums">{num(v)}</dd>
                    </div>
                  ))}
                </dl>
                <Link to={`/hr/attendance?month=${run.month}`} className="mt-3 inline-block text-sm text-brand-700 hover:underline">
                  Open the attendance register
                </Link>
              </Card>
              {run.status === 'draft' && (
                <Button variant="ghost" className="text-red-600" icon={<UserMinus className="h-4 w-4" />} onClick={() => setLeaving(true)}>
                  Leave out of this payroll
                </Button>
              )}
            </div>
            <Statement slip={slip} />
          </div>
          <ConfirmDialog open={leaving} onClose={() => setLeaving(false)} title={`Leave ${slip.user?.name} out?`} message="They get no payslip for this month. You can add them back while it is a draft; adjustments typed here are lost." confirmLabel="Leave out" loading={out.isPending} onConfirm={() => out.mutate(undefined)} />
        </>
      )}
    </QueryState>
  );
}

function Statement({ slip }: { slip: Payslip }) {
  const plus = [...(slip.earnings ?? []), ...(slip.adjustments ?? []).filter((l) => l.type === 'earning')];
  const minus = [
    ...(slip.deductions ?? []),
    ...(slip.lop_amount ? [{ name: `Loss of pay, ${num(slip.lop_days)} days`, amount: slip.lop_amount }] : []),
    ...(slip.adjustments ?? []).filter((l) => l.type === 'deduction'),
    ...(slip.advance_recovery ? [{ name: 'Salary advance taken back', amount: slip.advance_recovery }] : []),
  ];
  const part = (title: string, rows: { name: string; amount: number }[], cls: string) => (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <ul className="divide-y divide-slate-100">
        {rows.map((r, i) => (
          <li key={i} className="flex justify-between gap-3 py-1.5 text-sm">
            <span className="text-slate-700">{r.name}</span>
            <span className="tabular-nums">{money(r.amount)}</span>
          </li>
        ))}
        {!rows.length && <li className="py-1.5 text-sm text-slate-500">None</li>}
        <li className={`flex justify-between gap-3 py-1.5 text-sm font-semibold ${cls}`}>
          <span>Total</span>
          <span className="tabular-nums">{money(rows.reduce((a, r) => a + r.amount, 0))}</span>
        </li>
      </ul>
    </div>
  );
  return (
    <Card title="Payslip" className="self-start lg:sticky lg:top-4 lg:col-span-2">
      <div className="space-y-5">
        {part('Earnings', plus, 'text-slate-900')}
        {part('Deductions', minus, 'text-red-700')}
        <div className="flex items-baseline justify-between rounded-xl bg-emerald-50 p-4">
          <span className="font-medium text-emerald-900">Net pay</span>
          <span className="text-xl font-semibold tabular-nums text-emerald-900">{money(slip.net_pay)}</span>
        </div>
        {slip.note && <p className="text-sm text-slate-600">Note: {slip.note}</p>}
        {!!slip.advance_outstanding && <p className="text-xs text-slate-500">Salary advance still owed: {money(slip.advance_outstanding)}</p>}
      </div>
    </Card>
  );
}

const QUICK = { earning: ['Bonus', 'Incentive', 'Overtime', 'Arrears'], deduction: ['Fine', 'Loss or damage', 'Excess paid earlier'] } as const;

function Adjust({ runId, slip }: { runId: number; slip: Payslip }) {
  const [lines, setLines] = useState((slip.adjustments ?? []).map((l) => ({ ...l, amount: toMajor(l.amount) })));
  const [lop, setLop] = useState(num(slip.lop_days));
  const [advance, setAdvance] = useState(toMajor(slip.advance_recovery ?? 0));
  const [note, setNote] = useState(slip.note ?? '');
  const owes = !!slip.advance_outstanding;
  const dirty = JSON.stringify([lines, lop, advance, note]) !== JSON.stringify([(slip.adjustments ?? []).map((l) => ({ ...l, amount: toMajor(l.amount) })), num(slip.lop_days), toMajor(slip.advance_recovery ?? 0), slip.note ?? '']);
  const m = useApiMutation((body: object) => api.patch(`/hr/payroll/${runId}/payslips/${slip.id}`, body), { invalidate: [['payroll']], toastValidation: false });
  const e = (n: string) => fieldError(m.error, n);
  const save = () =>
    m.mutate({
      adjustments: lines.map((l) => ({ name: l.name.trim(), type: l.type, amount: toMinor(l.amount), ...(l.rule ? { rule: l.rule } : {}) })),
      note: note || null,
      ...(lop !== num(slip.lop_days) ? { lop_days: Number(lop || 0) } : {}),
      ...(owes && toMinor(advance) !== slip.advance_recovery ? { advance_recovery: toMinor(advance) } : {}),
    });

  // Leaving the page with something typed and not saved would lose it.
  useEffect(() => {
    if (!dirty) return;
    const warn = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return (
    <Card
      title="Adjustments for this month"
      actions={
        <Button size="sm" loading={m.isPending} disabled={!dirty || lines.some((l) => !l.name.trim() || !toMinor(l.amount))} onClick={save}>
          Save
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="space-y-2">
          {!lines.length && <p className="text-sm text-slate-500">Nothing added. A bonus, overtime, a fine… applies to this month only.</p>}
          {lines.map((l, i) => {
            const edit = (patch: Partial<typeof l>) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ...patch } : x)));
            return (
              <div key={i}>
                <div className="grid grid-cols-12 items-center gap-2">
                  <Select className="col-span-5 sm:col-span-3" aria-label="Add or deduct" value={l.type} onChange={(ev) => edit({ type: ev.target.value as 'earning' | 'deduction' })}>
                    <option value="earning">Add</option>
                    <option value="deduction">Deduct</option>
                  </Select>
                  <Input className="col-span-7 sm:col-span-5" list={`quick-${l.type}`} maxLength={60} placeholder="What for" aria-label="What for" value={l.name} onChange={(ev) => edit({ name: ev.target.value })} />
                  <Input className="col-span-10 sm:col-span-3" inputMode="decimal" placeholder="Amount" aria-label="Amount" value={l.amount} onChange={(ev) => edit({ amount: decimal(ev.target.value) })} />
                  <Button size="sm" variant="ghost" className="col-span-2 text-red-600 sm:col-span-1" aria-label={`Remove ${l.name || 'line'}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                {l.rule && <p className="mt-1 text-xs text-sky-700">Automatic, from your attendance rules. Recalculate works it out again.</p>}
                {(e(`adjustments.${i}.name`) ?? e(`adjustments.${i}.amount`)) && <p className="mt-1 text-xs text-red-600">{e(`adjustments.${i}.name`) ?? e(`adjustments.${i}.amount`)}</p>}
              </div>
            );
          })}
          {(['earning', 'deduction'] as const).map((k) => (
            <datalist key={k} id={`quick-${k}`}>
              {QUICK[k].map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          ))}
          {e('adjustments') && <p className="text-sm text-red-600">{e('adjustments')}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setLines((ls) => [...ls, { name: '', type: 'earning', amount: '' }])}>
              Add to pay
            </Button>
            <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setLines((ls) => [...ls, { name: '', type: 'deduction', amount: '' }])}>
              Deduct
            </Button>
          </div>
        </div>
        <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <Field label="Days without pay" error={e('lop_days')} hint={slip.lop_manual ? 'Set by hand.' : `From attendance. ${money(Math.round(slip.gross / slip.days_in_month))} a day.`}>
            <Input inputMode="decimal" value={lop} onChange={(ev) => setLop(decimal(ev.target.value))} />
          </Field>
          {owes && (
            <Field label="Salary advance to take back" error={e('advance_recovery')} hint={`${money(slip.advance_outstanding)} is owed.${slip.advance_manual ? ' Set by hand.' : ' Filled in from the plan.'}`}>
              <Input inputMode="decimal" value={advance} onChange={(ev) => setAdvance(decimal(ev.target.value))} />
            </Field>
          )}
          <Field label="Note on the payslip" className="sm:col-span-2" error={e('note')}>
            <Input value={note} maxLength={300} onChange={(ev) => setNote(ev.target.value)} />
          </Field>
        </div>
        {(slip.lop_manual || slip.advance_manual) && (
          <div className="flex flex-wrap gap-4 text-sm">
            {slip.lop_manual && (
              <button type="button" className="text-brand-700 hover:underline" onClick={() => m.mutate({ lop_days: null })}>
                Use days from attendance again
              </button>
            )}
            {slip.advance_manual && (
              <button type="button" className="text-brand-700 hover:underline" onClick={() => m.mutate({ advance_recovery: null })}>
                Follow the advance plan again
              </button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
