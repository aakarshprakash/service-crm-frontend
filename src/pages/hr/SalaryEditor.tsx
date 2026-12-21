import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, toMajor, toMinor } from '@/lib/format';
import type { EmployeeProfile, SalaryCalc, SalaryComponent, SalaryComponentMaster } from '@/lib/types';
import { Button, Combobox, Field, Input, Modal, Select } from '@/components/ui';
import { decimal } from './employeeParts';
import { thisMonth } from './hrParts';

interface Line { name: string; type: 'earning' | 'deduction'; calc: SalaryCalc; amount: string; percent: string }

const CALC_LABEL: Record<SalaryCalc, string> = { fixed: 'Fixed amount', percent_basic: '% of basic', percent_gross: '% of gross' };

export function useSalaryComponents() {
  return useQuery({ queryKey: ['salary-components'], queryFn: () => api.get<Envelope<SalaryComponentMaster[]>>('/hr/salary-components').then((r) => r.data) });
}

/** The same sums as the server: whole rupees for percentages, allowances before percentages of the gross. */
function amounts(basic: number, lines: Line[]): { each: number[]; gross: number; cut: number } {
  const rupees = (paise: number) => Math.round(paise / 100) * 100;
  const first = lines.map((l) => (l.calc === 'fixed' ? toMinor(l.amount) : l.calc === 'percent_basic' ? rupees((basic * Number(l.percent || 0)) / 100) : 0));
  const gross = basic + lines.reduce((a, l, i) => a + (l.type === 'earning' ? first[i]! : 0), 0);
  const each = lines.map((l, i) => (l.calc === 'percent_gross' ? rupees((gross * Number(l.percent || 0)) / 100) : first[i]!));
  return { each, gross, cut: lines.reduce((a, l, i) => a + (l.type === 'deduction' ? each[i]! : 0), 0) };
}

/** Salaries from before basic pay was kept apart: a "Basic" line becomes the basic pay, and the gross stays the same. */
function startingPoint(p: EmployeeProfile | null): { basic: number; components: SalaryComponent[] } {
  const components = p?.components ?? [];
  if (!p?.monthly_salary || p.basic_salary != null) return { basic: p?.basic_salary ?? 0, components };
  const earnings = components.filter((c) => c.type === 'earning');
  const rest = p.monthly_salary - earnings.reduce((a, c) => a + c.amount, 0);
  const line = earnings.find((c) => /^basic\b/i.test(c.name.trim()));
  if (!line) return { basic: rest, components };
  const others = components.filter((c) => c !== line);
  return { basic: line.amount, components: rest > 0 ? [...others, { name: 'Other allowances', type: 'earning', amount: rest }] : others };
}

/** Basic pay + allowances − deductions, from a month onwards. */
export function SalaryEditor({ userId, name, profile, onClose }: { userId: number; name: string; profile: EmployeeProfile | null; onClose: () => void }) {
  const master = useSalaryComponents();
  const old = profile?.basic_salary == null && !!profile?.monthly_salary; // only the gross is known
  const [start] = useState(() => startingPoint(profile));
  const [basic, setBasic] = useState(start.basic ? toMajor(start.basic) : '');
  const [lines, setLines] = useState<Line[]>(start.components.map((c) => ({ name: c.name, type: c.type, calc: c.calc ?? 'fixed', amount: toMajor(c.amount), percent: c.percent ? String(c.percent) : '' })));
  const [from, setFrom] = useState(thisMonth());
  const [reason, setReason] = useState('');
  const sum = useMemo(() => amounts(toMinor(basic), lines), [basic, lines]);
  const m = useApiMutation(
    () =>
      api.put(`/hr/employees/${userId}/salary`, {
        basic_salary: toMinor(basic),
        effective_from: from,
        reason: reason || null,
        components: lines.map((l) => ({ name: l.name.trim(), type: l.type, calc: l.calc, amount: l.calc === 'fixed' ? toMinor(l.amount) : null, percent: l.calc === 'fixed' ? null : Number(l.percent || 0) })),
      }),
    { invalidate: [['hr', 'employee', String(userId)], ['hr-employees'], ['payroll']], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const edit = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const section = (type: 'earning' | 'deduction', title: string, add: string) => {
    const used = new Set(lines.map((l) => l.name.toLowerCase()));
    const options = (master.data ?? []).filter((c) => c.type === type && c.is_active);
    return (
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>
        <div className="space-y-2">
          {lines.map((l, i) =>
            l.type !== type ? null : (
              <div key={i} className="rounded-lg border border-slate-200 p-2 sm:border-0 sm:p-0">
                <div className="grid grid-cols-12 items-start gap-2">
                  <Combobox
                    className="col-span-12 sm:col-span-5"
                    aria-label={`${title} name`}
                    value={l.name}
                    clearable={false}
                    placeholder="Choose or type"
                    options={[...options.filter((c) => c.name === l.name || !used.has(c.name.toLowerCase())).map((c) => ({ value: c.name, label: c.name })), ...(l.name && !options.some((c) => c.name === l.name) ? [{ value: l.name, label: l.name }] : [])]}
                    onCreate={(term) => edit(i, { name: term })}
                    createLabel={(term) => `Use “${term}” here only`}
                    onChange={(v) => {
                      const c = options.find((x) => x.name === v);
                      edit(i, c ? { name: v, calc: c.calc, amount: c.amount ? toMajor(c.amount) : '', percent: c.percent ? String(c.percent) : '' } : { name: v });
                    }}
                  />
                  <Select className="col-span-5 sm:col-span-3" aria-label="How it is worked out" value={l.calc} onChange={(ev) => edit(i, { calc: ev.target.value as SalaryCalc })}>
                    {(type === 'earning' ? (['fixed', 'percent_basic'] as const) : (['fixed', 'percent_basic', 'percent_gross'] as const)).map((c) => (
                      <option key={c} value={c}>
                        {CALC_LABEL[c]}
                      </option>
                    ))}
                  </Select>
                  <div className="col-span-5 sm:col-span-3">
                    {l.calc === 'fixed' ? (
                      <Input inputMode="decimal" placeholder="Amount" aria-label="Amount" value={l.amount} onChange={(ev) => edit(i, { amount: decimal(ev.target.value) })} />
                    ) : (
                      <>
                        <Input inputMode="decimal" placeholder="%" aria-label="Percent" value={l.percent} onChange={(ev) => edit(i, { percent: decimal(ev.target.value) })} />
                        <p className="mt-0.5 text-right text-xs tabular-nums text-slate-500">= {money(sum.each[i])}</p>
                      </>
                    )}
                  </div>
                  <Button size="sm" variant="ghost" className="col-span-2 text-red-600 sm:col-span-1" aria-label={`Remove ${l.name || 'line'}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                {(e(`components.${i}.name`) ?? e(`components.${i}.calc`) ?? e(`components.${i}.percent`) ?? e(`components.${i}.amount`)) && (
                  <p className="mt-1 text-xs text-red-600">{e(`components.${i}.name`) ?? e(`components.${i}.calc`) ?? e(`components.${i}.percent`) ?? e(`components.${i}.amount`)}</p>
                )}
              </div>
            ),
          )}
        </div>
        <Button size="sm" variant="secondary" className="mt-2" icon={<Plus className="h-4 w-4" />} disabled={lines.length >= 20} onClick={() => setLines((ls) => [...ls, { name: '', type, calc: 'fixed', amount: '', percent: '' }])}>
          {add}
        </Button>
      </section>
    );
  };

  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={`${name}: salary`}
      description={old ? 'Basic pay is now kept apart from allowances. Check the split before saving.' : 'Full-month amounts. Payroll takes off loss of pay for absent days.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!toMinor(basic) || lines.some((l) => !l.name.trim())} onClick={() => m.mutate(undefined)}>
            Save salary
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Basic pay per month" required error={e('basic_salary')}>
            <Input inputMode="decimal" value={basic} onChange={(ev) => setBasic(decimal(ev.target.value))} />
          </Field>
          <Field label="Applies from" required error={e('effective_from')} hint="Payslips of earlier months stay as they are.">
            <Input type="month" value={from} onChange={(ev) => setFrom(ev.target.value)} />
          </Field>
          <Field label="Reason" error={e('reason')}>
            <Input value={reason} maxLength={200} placeholder="e.g. Yearly raise" onChange={(ev) => setReason(ev.target.value)} />
          </Field>
        </div>
        {section('earning', 'Allowances', 'Add allowance')}
        {section('deduction', 'Deductions', 'Add deduction')}
        {(e('components') ?? e('monthly_salary')) && <p className="text-sm text-red-600">{e('components') ?? e('monthly_salary')}</p>}
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-4 text-center">
          {(
            [
              ['Gross salary', sum.gross, 'text-slate-900'],
              ['Deductions', sum.cut, 'text-red-700'],
              ['Take-home, full month', sum.gross - sum.cut, sum.cut > sum.gross ? 'text-red-700' : 'text-emerald-700'],
            ] as const
          ).map(([label, v, cls]) => (
            <div key={label}>
              <p className="text-xs text-slate-500">{label}</p>
              <p className={`text-base font-semibold tabular-nums ${cls}`}>{money(v)}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          The lists come from{' '}
          <Link to="/hr/salary-components" className="text-brand-700 hover:underline">
            Salary components
          </Link>
          .
        </p>
      </div>
    </Modal>
  );
}
