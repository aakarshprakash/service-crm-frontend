import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BadgeCheck, Calculator, Download, Trash2, Undo2, UserPlus, Wallet } from 'lucide-react';
import { api, download, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, today } from '@/lib/format';
import type { PayrollRun, Payslip } from '@/lib/types';
import { Badge, Button, Card, ConfirmDialog, DataTable, Field, Input, Modal, PageHeader, QueryState, Select, StatCard, toast } from '@/components/ui';
import { Hint } from '@/components/tutorial';
import { RUN_TONE } from './PayrollPage';
import { AttendanceWaiting } from './OvertimePage';
import { monthName, num } from './hrParts';

export const slipDeductions = (p: Payslip) => (p.deductions ?? []).reduce((a, d) => a + d.amount, 0) + p.lop_amount + p.other_deduction + (p.advance_recovery ?? 0);

/** One month's payroll: check each payslip, finalize, pay. A row opens the payslip. */
export default function PayrollRunDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['payroll', id], queryFn: () => api.get<Envelope<PayrollRun>>(`/hr/payroll/${id}`).then((r) => r.data) });
  const [dialog, setDialog] = useState<'finalize' | 'pay' | 'delete' | 'reopen' | 'undo' | null>(null);
  const close = () => setDialog(null);
  const again = { invalidate: [['payroll'], ['salary-advances']], onSuccess: close };
  const finalize = useApiMutation(() => api.post(`/hr/payroll/${id}/finalize`), again);
  const reopen = useApiMutation(() => api.post(`/hr/payroll/${id}/reopen`), again);
  const undo = useApiMutation(() => api.delete(`/hr/payroll/${id}/pay`), { invalidate: [['payroll'], ['books'], ['expenses']], onSuccess: close });
  const del = useApiMutation(() => api.delete(`/hr/payroll/${id}`), { invalidate: [['payroll']], onSuccess: () => navigate('/hr/payroll') });
  const put = { onSuccess: (r: Envelope<PayrollRun>) => qc.setQueryData(['payroll', id], r.data) };
  const recalc = useApiMutation(() => api.post<Envelope<PayrollRun>>(`/hr/payroll/${id}/recalculate`), put);
  const person = useApiMutation((v: { user_id: number; out: boolean }) => api.post<Envelope<PayrollRun>>(`/hr/payroll/${id}/leave-out`, v), put);
  const run = q.data;
  const draft = run?.status === 'draft';
  const missing = run?.missing ?? [];
  const noBank = draft ? (run?.payslips ?? []).filter((p) => p.no_bank).length : 0;

  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {run && (
        <>
          <PageHeader
            back={
              <Link to="/hr/payroll" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
                <ArrowLeft className="h-4 w-4" /> Payroll
              </Link>
            }
            title={
              <span className="flex items-center gap-3">
                Payroll · {monthName(run.month)} <Badge tone={RUN_TONE[run.status]}>{run.status}</Badge>
              </span>
            }
            description={draft ? 'Open each payslip to check it or add a bonus or deduction. Finalize when all are right: staff see their payslips then.' : run.status === 'finalized' ? 'Finalized: staff can see their payslips. Mark as paid once salaries are transferred.' : 'Paid: salaries were recorded as expenses under “Salaries & wages”.'}
            actions={
              <>
                {draft && (
                  <>
                    <Button variant="ghost" className="text-red-600" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDialog('delete')}>
                      Delete draft
                    </Button>
                    <Hint text="Use it after correcting attendance, leave, a salary or an advance. What you typed on the payslips stays.">
                      <Button variant="secondary" icon={<Calculator className="h-4 w-4" />} loading={recalc.isPending} onClick={() => recalc.mutate(undefined)}>
                        Recalculate
                      </Button>
                    </Hint>
                    <Hint text="Locks the payslips and the month’s attendance, takes the salary advances off what is owed, and lets staff download their payslips.">
                      <Button icon={<BadgeCheck className="h-4 w-4" />} onClick={() => setDialog('finalize')}>
                        Finalize
                      </Button>
                    </Hint>
                  </>
                )}
                {run.status === 'finalized' && (
                  <>
                    <Button variant="secondary" icon={<Undo2 className="h-4 w-4" />} onClick={() => setDialog('reopen')}>
                      Back to draft
                    </Button>
                    <Hint text="Records each net salary as an expense (Salaries & wages) on the pay date, so it shows in the books and profit & loss.">
                      <Button icon={<Wallet className="h-4 w-4" />} onClick={() => setDialog('pay')}>
                        Mark as paid
                      </Button>
                    </Hint>
                  </>
                )}
                {run.status === 'paid' && (
                  <Button variant="secondary" icon={<Undo2 className="h-4 w-4" />} onClick={() => setDialog('undo')}>
                    Undo payment
                  </Button>
                )}
              </>
            }
          />
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Employees" value={run.payslips?.length ?? 0} tone="slate" />
            <StatCard label="Gross (incl. bonus)" value={money(run.total_gross)} tone="blue" />
            <StatCard label="Deductions" value={money(run.total_deductions)} tone="amber" />
            <StatCard label="Net pay" value={money(run.total_net)} tone="green" />
          </div>
          {draft && <AttendanceWaiting month={run.month} after="Decide them, then press Recalculate so this draft uses them." />}
          {missing.length > 0 && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-medium">Not on this payroll</p>
              <ul className="mt-2 space-y-1.5">
                {missing.map((p) => (
                  <li key={p.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link to={`/hr/employees/${p.user_id}?tab=salary`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                    <span>{{ no_salary: 'no salary set', left_out: 'left out by you', new: 'salary set after this draft was made' }[p.reason]}</span>
                    {p.reason !== 'no_salary' && (
                      <Button size="sm" variant="secondary" icon={<UserPlus className="h-3.5 w-3.5" />} disabled={person.isPending} onClick={() => person.mutate({ user_id: p.user_id, out: false })}>
                        Add
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {noBank > 0 && <p className="mb-4 text-sm text-slate-600">{noBank === 1 ? 'One person has' : `${noBank} people have`} no bank account saved.</p>}
          <Card padded={false}>
            <DataTable
              rows={run.payslips}
              onRowClick={(p) => navigate(`/hr/payroll/${run.id}/payslips/${p.id}`)}
              columns={[
                {
                  key: 'n',
                  header: 'Employee',
                  render: (p) => (
                    <div>
                      <p className="font-medium text-slate-900">
                        {p.user?.name} {p.last_salary && <Badge tone="amber">Last salary</Badge>}
                      </p>
                      <p className="text-xs text-slate-500">{[p.employee_code, p.designation ?? p.user?.branch?.name].filter(Boolean).join(' · ')}</p>
                    </div>
                  ),
                },
                {
                  key: 'att',
                  header: 'Attendance',
                  hideOnMobile: true,
                  render: (p) => (
                    <div className="text-xs text-slate-600">
                      <p>
                        Present {num(p.present_days)} of {num(p.working_days)} · leave {num(p.paid_leave_days)}
                      </p>
                      <p className={p.lop_days ? 'text-red-700' : ''}>
                        {num(p.lop_days)} days without pay{p.lop_manual && ' (set by hand)'}
                      </p>
                    </div>
                  ),
                },
                { key: 'g', header: 'Gross', hideOnMobile: true, className: 'text-right tabular-nums', headerClassName: 'text-right', render: (p) => money(p.gross) },
                {
                  key: 'adj',
                  header: 'Adjustments',
                  hideOnMobile: true,
                  render: (p) =>
                    p.adjustments?.length || p.advance_recovery || p.note ? (
                      <ul className="text-xs">
                        {p.adjustments?.map((l, i) => (
                          <li key={i} className={l.type === 'earning' ? 'text-emerald-700' : 'text-red-700'}>
                            {l.type === 'earning' ? '+' : '−'} {money(l.amount)} {l.name}
                          </li>
                        ))}
                        {!!p.advance_recovery && <li className="text-red-700">− {money(p.advance_recovery)} Salary advance</li>}
                        {p.note && <li className="text-slate-500">“{p.note}”</li>}
                      </ul>
                    ) : (
                      <span className="text-slate-400">—</span>
                    ),
                },
                { key: 'd', header: 'All deductions', hideOnMobile: true, className: 'text-right tabular-nums text-red-700', headerClassName: 'text-right', render: (p) => money(slipDeductions(p)) },
                { key: 'net', header: 'Net pay', className: 'text-right tabular-nums font-semibold', headerClassName: 'text-right', render: (p) => money(p.net_pay) },
                {
                  key: 'a',
                  header: '',
                  className: 'text-right',
                  render: (p) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Download ${p.user?.name}’s payslip`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        download(`/hr/payslips/${p.id}/pdf`, `payslip-${run.month}.pdf`).catch((err) => toast.error(err.message));
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
          {dialog === 'pay' && <PayDialog runId={run.id} total={run.total_net} onClose={close} />}
          <ConfirmDialog open={dialog === 'finalize'} onClose={close} tone="primary" title="Finalize payroll?" message={`${run.payslips?.length ?? 0} payslips, ${money(run.total_net)} to pay. Staff are told, and the month’s attendance is locked. Until it is paid you can still take it back to a draft.`} confirmLabel="Finalize" loading={finalize.isPending} onConfirm={() => finalize.mutate(undefined)} />
          <ConfirmDialog open={dialog === 'reopen'} onClose={close} tone="primary" title="Take it back to a draft?" message="Staff can’t see these payslips until you finalize again, and attendance for the month opens for correction." confirmLabel="Back to draft" loading={reopen.isPending} onConfirm={() => reopen.mutate(undefined)} />
          <ConfirmDialog open={dialog === 'undo'} onClose={close} title="Undo the payment?" message="The salary expenses are removed from the books. The payroll stays finalized." confirmLabel="Undo payment" loading={undo.isPending} onConfirm={() => undo.mutate(undefined)} />
          <ConfirmDialog open={dialog === 'delete'} onClose={close} title="Delete this draft?" message="You can run payroll for the month again afterwards." confirmLabel="Delete" loading={del.isPending} onConfirm={() => del.mutate(undefined)} />
        </>
      )}
    </QueryState>
  );
}

function PayDialog({ runId, total, onClose }: { runId: number; total: number; onClose: () => void }) {
  const [form, setForm] = useState({ payment_method: 'bank_transfer', paid_on: today() });
  const m = useApiMutation(() => api.post(`/hr/payroll/${runId}/pay`, form), { invalidate: [['payroll'], ['books'], ['expenses']], toastValidation: false, onSuccess: onClose });
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`Mark ${money(total)} as paid`}
      description="Each net salary is recorded as a “Salaries & wages” expense."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Mark as paid
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Paid by" error={fieldError(m.error, 'payment_method')}>
          <Select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
            <option value="bank_transfer">Bank transfer</option>
            <option value="upi">UPI</option>
            <option value="cheque">Cheque</option>
            <option value="cash">Cash</option>
          </Select>
        </Field>
        <Field label="Paid on" error={fieldError(m.error, 'paid_on') ?? fieldError(m.error, 'status')}>
          <Input type="date" max={today()} value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
