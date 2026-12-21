import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, toMajor, toMinor } from '@/lib/format';
import type { SalaryCalc, SalaryComponentMaster } from '@/lib/types';
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, QueryState, Select } from '@/components/ui';
import { decimal } from './employeeParts';
import { useSalaryComponents } from './SalaryEditor';

export function componentRate(c: Pick<SalaryComponentMaster, 'calc' | 'amount' | 'percent'>): string {
  if (c.calc === 'percent_basic') return `${c.percent}% of basic`;
  if (c.calc === 'percent_gross') return `${c.percent}% of gross`;
  return c.amount ? money(c.amount) : 'Entered per employee';
}

/** The allowances and deductions offered when setting a salary. */
export default function SalaryComponentsPage() {
  const q = useSalaryComponents();
  const [editing, setEditing] = useState<Partial<SalaryComponentMaster> | null>(null);
  const [removing, setRemoving] = useState<SalaryComponentMaster | null>(null);
  const del = useApiMutation((id: number) => api.delete(`/hr/salary-components/${id}`), { invalidate: [['salary-components']], onSuccess: () => setRemoving(null) });

  const group = (type: 'earning' | 'deduction', title: string, hint: string) => {
    const rows = (q.data ?? []).filter((c) => c.type === type);
    return (
      <Card
        padded={false}
        title={
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">{hint}</p>
          </div>
        }
        actions={
          <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing({ type, calc: 'fixed', is_active: true })}>
            Add
          </Button>
        }
      >
        {!rows.length ? (
          <EmptyState title={`No ${title.toLowerCase()} yet`} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    {c.name} {!c.is_active && <Badge>Hidden</Badge>}
                  </p>
                  <p className="text-xs text-slate-500">{componentRate(c)}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" aria-label={`Delete ${c.name}`} onClick={() => setRemoving(c)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  };

  return (
    <>
      <PageHeader
        back={
          <Link to="/hr/employees" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
            <ArrowLeft className="h-4 w-4" /> Employees & salary
          </Link>
        }
        title="Salary components"
        description="The allowances and deductions you choose from when setting someone’s salary. Changing one here does not change salaries already set."
      />
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        <div className="grid gap-6 lg:grid-cols-2">
          {group('earning', 'Allowances', 'Added to basic pay')}
          {group('deduction', 'Deductions', 'Taken off every month')}
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Check the PF, ESI and tax rates with your accountant. A bonus or a fine for one month only goes on that month’s payslip, under Payroll.
        </p>
      </QueryState>
      {editing && <ComponentDialog value={editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} title={`Delete ${removing?.name}?`} message="It is no longer offered for new salaries. Salaries that already use it stay as they are." confirmLabel="Delete" loading={del.isPending} onConfirm={() => removing && del.mutate(removing.id)} />
    </>
  );
}

function ComponentDialog({ value, onClose }: { value: Partial<SalaryComponentMaster>; onClose: () => void }) {
  const [form, setForm] = useState({ name: value.name ?? '', type: value.type ?? 'earning', calc: (value.calc ?? 'fixed') as SalaryCalc, amount: value.amount ? toMajor(value.amount) : '', percent: value.percent ? String(value.percent) : '', is_active: value.is_active ?? true });
  const m = useApiMutation(
    () => {
      const body = { name: form.name.trim(), type: form.type, calc: form.calc, is_active: form.is_active, ...(form.calc === 'fixed' ? { amount: toMinor(form.amount) } : { percent: Number(form.percent || 0) }) };
      return value.id ? api.patch(`/hr/salary-components/${value.id}`, body) : api.post('/hr/salary-components', body);
    },
    { invalidate: [['salary-components']], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={value.id ? `Edit ${value.name}` : form.type === 'earning' ? 'Add allowance' : 'Add deduction'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!form.name.trim()} onClick={() => m.mutate(undefined)}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name" required error={e('name') ?? e('type')}>
          <Input value={form.name} maxLength={60} placeholder={form.type === 'earning' ? 'e.g. Night allowance' : 'e.g. Health insurance'} onChange={(ev) => setForm({ ...form, name: ev.target.value })} />
        </Field>
        <Field label="How it is worked out" error={e('calc')}>
          <Select value={form.calc} onChange={(ev) => setForm({ ...form, calc: ev.target.value as SalaryCalc })}>
            <option value="fixed">Fixed amount each month</option>
            <option value="percent_basic">Percentage of basic pay</option>
            {form.type === 'deduction' && <option value="percent_gross">Percentage of gross salary</option>}
          </Select>
        </Field>
        {form.calc === 'fixed' ? (
          <Field label="Usual amount" error={e('amount')} hint="Can be changed for each employee. Leave empty to enter it each time.">
            <Input inputMode="decimal" value={form.amount} onChange={(ev) => setForm({ ...form, amount: decimal(ev.target.value) })} />
          </Field>
        ) : (
          <Field label="Percent" required error={e('percent')}>
            <Input inputMode="decimal" value={form.percent} onChange={(ev) => setForm({ ...form, percent: decimal(ev.target.value) })} />
          </Field>
        )}
        <Checkbox label="Offer it when setting a salary" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
      </div>
    </Modal>
  );
}
