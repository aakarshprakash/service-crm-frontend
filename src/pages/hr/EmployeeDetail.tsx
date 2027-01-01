import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Download, Eye, FileUp, HandCoins, IndianRupee, LogOut, Pencil, Trash2, UserCheck } from 'lucide-react';
import { api, download, openFile, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation, useLookups } from '@/lib/hooks';
import { date, dateTime, daysFromToday, money, today } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ChecklistItem, EmployeeDetail as Detail, EmployeeDocument, EmployeeProfile, StaffUser } from '@/lib/types';
import { Avatar, Badge, Button, Card, Checkbox, ConfirmDialog, DefinitionList, EmptyState, Field, Input, Modal, PageHeader, QueryState, Select, Tabs, Textarea, toast } from '@/components/ui';
import { StatusBadge } from '@/components/domain';
import { PasswordActions } from '@/pages/users/PasswordActions';
import { AccessTab, AttendanceTab, JobStats, LeaveTab, RecentJobs, type MemberStats } from '@/pages/users/TeamMember';
import { UserDialog } from '@/pages/users/TeamPage';
import { ContactLinks, DutyBadge, LoginActions, RoleBadges } from '@/pages/users/userParts';
import { EMPLOYMENT, EXIT_TYPES, StageBadge, WorkingDaysPicker, workingDaysLabel } from './employeeParts';
import { monthName, num } from './hrParts';
import { RUN_TONE } from './PayrollPage';
import { AdvanceRow, NewAdvance } from './SalaryAdvancesPage';
import { SalaryEditor } from './SalaryEditor';

type Tab = 'overview' | 'access' | 'attendance' | 'salary' | 'advances' | 'documents' | 'leave';

/** One employee: who they are, their salary, papers, advances and what is left to do when joining or leaving. */
export default function EmployeeDetail() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { can, user: me } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') ?? 'overview') as Tab;
  const key = ['hr', 'employee', id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Envelope<Detail>>(`/hr/employees/${id}`).then((r) => r.data) });
  // Their login: roles, areas, duty and job numbers. An accountant sees the HR details only.
  const login = useQuery({ queryKey: ['users', id], queryFn: () => api.get<Envelope<StaffUser & { stats?: MemberStats | null }>>(`/users/${id}`).then((r) => r.data), enabled: can('users.view') });
  const u = login.data;
  const manage = can('users.manage');
  const { data: lookups } = useLookups();
  const [dialog, setDialog] = useState<'personal' | 'job' | 'bank' | 'salary' | 'exit' | 'complete' | 'rejoin' | 'activate' | 'advance' | 'login' | null>(null);
  const close = () => setDialog(null);
  const stage = useApiMutation((body: object) => api.post<Envelope<Detail>>(`/hr/employees/${id}/stage`, body), {
    invalidate: [['hr-employees'], ['users']],
    onSuccess: (r) => {
      qc.setQueryData(key, r.data);
      close();
    },
  });
  const d = q.data;
  const p = d?.profile;

  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {d && p && (
        <>
          <PageHeader
            back={
              <Link to="/hr/employees" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
                <ArrowLeft className="h-4 w-4" /> Employees
              </Link>
            }
            title={
              <span className="flex flex-wrap items-center gap-3">
                <Avatar name={d.user.name} className="h-11 w-11 text-sm" />
                {d.user.name} <StageBadge stage={p.stage} />
                {u && <RoleBadges role={u.role} extra={u.extra_roles} />}
                {u && u.status !== 'active' && <StatusBadge status={u.status} />}
                {u?.role === 'technician' && u.status === 'active' && <DutyBadge status={u.punch_status} />}
              </span>
            }
            description={[p.employee_code, p.designation ?? t(`role.${d.user.role}`), p.department, d.user.branch].filter(Boolean).join(' · ')}
            actions={
              <>
                <ContactLinks phone={d.user.phone} email={d.user.email} />
                {manage && u && (
                  <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setDialog('login')}>
                    Edit login & roles
                  </Button>
                )}
                {p.stage === 'active' && (
                  <Button variant="secondary" icon={<LogOut className="h-4 w-4" />} disabled={d.user.id === me?.id} onClick={() => setDialog('exit')}>
                    Start exit
                  </Button>
                )}
                {p.stage === 'onboarding' && (
                  <Button icon={<UserCheck className="h-4 w-4" />} onClick={() => setDialog('activate')}>
                    Finish onboarding
                  </Button>
                )}
                {p.stage === 'notice' && (
                  <>
                    <Button variant="secondary" loading={stage.isPending} onClick={() => stage.mutate({ action: 'cancel_exit' })}>
                      Cancel exit
                    </Button>
                    <Button icon={<LogOut className="h-4 w-4" />} disabled={d.user.id === me?.id} onClick={() => setDialog('complete')}>
                      Complete exit
                    </Button>
                  </>
                )}
                {p.stage === 'exited' && <Button onClick={() => setDialog('rejoin')}>Rejoin</Button>}
              </>
            }
          />
          {p.stage === 'notice' && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Last working day <strong>{date(p.date_of_leaving)}</strong>
              {p.exit_type && ` · ${EXIT_TYPES[p.exit_type] ?? p.exit_type}`}
              {p.resigned_on && ` · told us on ${date(p.resigned_on)}`}
              {p.exit_reason && ` · “${p.exit_reason}”`}{' '}
              <button type="button" className="font-medium underline" onClick={() => setDialog('exit')}>
                Change
              </button>
            </div>
          )}
          <Tabs<Tab>
            className="mb-6"
            value={tab}
            onChange={(v) => setParams(v === 'overview' ? {} : { tab: v }, { replace: true })}
            tabs={[
              { value: 'overview', label: 'Overview' },
              ...(manage && u ? [{ value: 'access' as Tab, label: 'Access & security' }] : []),
              ...(can('hr.view') && u ? [{ value: 'attendance' as Tab, label: 'Attendance' }] : []),
              { value: 'salary', label: 'Salary' },
              { value: 'advances', label: 'Advances', count: d.advances.length || undefined },
              { value: 'documents', label: 'Documents', count: d.documents.length || undefined },
              { value: 'leave', label: 'Leave & assets' },
            ]}
          />

          {tab === 'overview' && u?.stats && (
            <div className="mb-6">
              <JobStats stats={u.stats} />
            </div>
          )}
          {tab === 'overview' && (
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="space-y-6 lg:col-span-3">
                <Card title="Personal" actions={<EditButton onClick={() => setDialog('personal')} />}>
                  <DefinitionList
                    items={[
                      ['Mobile', d.user.phone],
                      ['Work email', d.user.email],
                      ['Personal email', p.personal_email],
                      ['Date of birth', p.date_of_birth && date(p.date_of_birth)],
                      ['Blood group', p.blood_group],
                      ['Address', p.address],
                      ['Emergency contact', p.emergency_phone && `${p.emergency_name ?? ''}${p.emergency_relation ? ` (${p.emergency_relation})` : ''} · ${p.emergency_phone}`],
                    ]}
                  />
                </Card>
                <Card title="Job" actions={<EditButton onClick={() => setDialog('job')} />}>
                  <DefinitionList
                    items={[
                      ['Employee code', p.employee_code],
                      ['Designation', p.designation],
                      ['Department', p.department],
                      ['Employment', p.employment_type && EMPLOYMENT[p.employment_type]],
                      ['Joined', p.date_of_joining && date(p.date_of_joining)],
                      ['Probation ends', p.probation_ends_on && date(p.probation_ends_on)],
                      ['Shift', p.shift?.name ?? 'Company default'],
                      ['Attendance', p.track_attendance === false ? 'Not tracked (paid unless on leave)' : 'From punches'],
                      ['Working days', p.weekly_offs ? `${workingDaysLabel(p.weekly_offs)} (own days)` : `${workingDaysLabel(shiftOf(lookups?.shifts, p.shift?.id)?.weekly_offs)} (from shift)`],
                    ]}
                  />
                </Card>
                <Card title="Bank & statutory" actions={<EditButton onClick={() => setDialog('bank')} />}>
                  <DefinitionList
                    items={[
                      ['Bank', p.bank_name],
                      ['Account number', p.bank_account],
                      ['IFSC', p.ifsc],
                      ['PAN', p.pan],
                      ['UAN (PF)', p.uan],
                      ['ESI number', p.esi_no],
                    ]}
                  />
                </Card>
              </div>
              <div className="space-y-6 lg:col-span-2">
                <Checklist userId={id} detail={d} />
                {u && (
                  <Card title="Login & roles" actions={manage && <EditButton onClick={() => setDialog('login')} />}>
                    <DefinitionList
                      columns={1}
                      items={[
                        ['Role', <RoleBadges key="r" role={u.role} extra={u.extra_roles} />],
                        ['Sign-in', <StatusBadge key="s" status={u.status} />],
                        ['Branch', u.branch?.name],
                        ...(u.role === 'technician' ? [['Areas covered', u.service_locations?.length ? u.service_locations.map((l) => l.name).join(', ') : 'None: auto-assignment skips them'] as [string, string]] : []),
                        ['Last sign-in', u.last_login_at ? dateTime(u.last_login_at) : 'Never'],
                      ]}
                    />
                    {manage && u.id !== me?.id && (
                      <div className="mt-4 space-y-2">
                        {u.status !== 'inactive' && <PasswordActions user={u} />}
                        <LoginActions user={u} exited={p.stage === 'exited'} />
                      </div>
                    )}
                  </Card>
                )}
                {u?.stats && <RecentJobs userId={u.id} stats={u.stats} />}
              </div>
            </div>
          )}
          {tab === 'access' && manage && u && <AccessTab u={u} self={u.id === me?.id} />}
          {tab === 'attendance' && can('hr.view') && u && <AttendanceTab u={u} />}
          {tab === 'salary' && <SalaryTab userId={id} d={d} onEdit={() => setDialog('salary')} />}
          {tab === 'advances' && (
            <Card
              padded={false}
              title="Salary advances"
              actions={
                <Button size="sm" icon={<HandCoins className="h-4 w-4" />} disabled={d.user.status === 'inactive'} onClick={() => setDialog('advance')}>
                  New advance
                </Button>
              }
            >
              {d.advances.length ? <ul className="divide-y divide-slate-100">{d.advances.map((a) => <AdvanceRow key={a.id} a={a} />)}</ul> : <EmptyState title="No advances" message="Money given before payday is added here and comes off the next salaries." />}
            </Card>
          )}
          {tab === 'documents' && <Documents userId={id} d={d} />}
          {tab === 'leave' && (
            <div className="grid gap-6 lg:grid-cols-2">
              {can('leave.approve') && u ? (
                <div className="lg:col-span-2">
                  <LeaveTab u={u} />
                </div>
              ) : (
                <Card title={`Leave in ${new Date().getFullYear()}`}>
                  <ul className="divide-y divide-slate-100 text-sm">
                    {d.balances.map((b) => (
                      <li key={b.leave_type.id} className="flex justify-between gap-3 py-2">
                        <span>{b.leave_type.name}</span>
                        <span className="tabular-nums text-slate-600">
                          <strong className="text-slate-900">{num(b.used)}</strong>
                          {b.quota > 0 && ` of ${num(b.quota)}`} used{b.pending > 0 && ` · ${num(b.pending)} waiting`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              <Card title="Company assets with them">
                {d.assets.length ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {d.assets.map((a) => (
                      <li key={a.id} className="py-2">
                        <Link to={`/assets/${a.id}`} className="font-medium text-brand-700 hover:underline">
                          {a.name}
                        </Link>
                        <p className="text-xs text-slate-500">{[a.asset_code, a.serial_no].filter(Boolean).join(' · ')}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">Nothing issued to them.</p>
                )}
              </Card>
            </div>
          )}

          {(dialog === 'personal' || dialog === 'job' || dialog === 'bank') && <DetailsDialog key={dialog} part={dialog} userId={id} profile={p} onClose={close} />}
          {dialog === 'login' && u && <UserDialog user={u} onClose={close} />}
          {dialog === 'salary' && <SalaryEditor userId={d.user.id} name={d.user.name} profile={p} onClose={close} />}
          {dialog === 'advance' && <NewAdvance employee={{ id: d.user.id, name: d.user.name, monthly_salary: p.monthly_salary }} onClose={close} />}
          {dialog === 'exit' && <ExitDialog profile={p} name={d.user.name} m={stage} onClose={close} />}
          {dialog === 'complete' && <CompleteExit d={d} m={stage} onClose={close} />}
          {(dialog === 'activate' || dialog === 'rejoin') && (
            <JoinDialog title={dialog === 'activate' ? `${d.user.name} is ready to work` : `${d.user.name} is coming back`} open={dialog === 'activate' ? d.checklist.filter((c) => !c.done).map((c) => c.label) : []} action={dialog} joined={dialog === 'activate' ? p.date_of_joining : null} m={stage} onClose={close} />
          )}
        </>
      )}
    </QueryState>
  );
}

type StageMutation = { mutate: (body: object) => void; isPending: boolean; error: unknown };

function EditButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={onClick}>
      Edit
    </Button>
  );
}

// ---- Checklist ----------------------------------------------------------------------

function Checklist({ userId, detail }: { userId: string; detail: Detail }) {
  const qc = useQueryClient();
  const tick = useApiMutation((v: { key: string; done: boolean }) => api.post<Envelope<ChecklistItem[]>>(`/hr/employees/${userId}/checklist`, v), {
    onSuccess: (r) => qc.setQueryData<Detail>(['hr', 'employee', userId], (old) => old && { ...old, checklist: r.data }),
  });
  const { stage } = detail.profile;
  const list = detail.checklist;
  const done = list.filter((i) => i.done).length;
  const [open, setOpen] = useState(stage !== 'active');
  return (
    <Card
      title={stage === 'notice' || stage === 'exited' ? 'Leaving checklist' : stage === 'onboarding' ? 'Joining checklist' : 'Records'}
      actions={
        <button type="button" className="text-sm tabular-nums text-slate-600" onClick={() => setOpen(!open)} aria-expanded={open}>
          {done} of {list.length} done
        </button>
      }
    >
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${(done / Math.max(1, list.length)) * 100}%` }} />
      </div>
      {!open ? (
        <button type="button" className="text-sm text-brand-700 hover:underline" onClick={() => setOpen(true)}>
          {done === list.length ? 'Everything is in place' : `${list.length - done} missing: show the list`}
        </button>
      ) : (
        <ul className="space-y-1">
          {list.map((i) => (
            <li key={i.key}>
              <button
                type="button"
                disabled={!i.manual || i.auto || tick.isPending}
                onClick={() => tick.mutate({ key: i.key, done: !i.done })}
                title={i.auto ? 'Ticked by itself from the records' : i.manual ? 'Click to tick' : 'Ticks itself once it is settled'}
                className={cn('flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left text-sm', i.manual && !i.auto && 'hover:bg-slate-50')}
              >
                <span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', i.done ? 'border-emerald-600 bg-emerald-600 text-white' : i.blocks ? 'border-red-400' : 'border-slate-300')}>{i.done && <Check className="h-3.5 w-3.5" aria-hidden />}</span>
                <span>
                  <span className={i.done ? 'text-slate-500' : 'font-medium text-slate-900'}>{i.label}</span>
                  {!i.done && i.detail && <span className="block text-xs text-red-700">{i.detail}</span>}
                  {i.done && !i.auto && i.by && (
                    <span className="block text-xs text-slate-500">
                      {i.by}, {date(i.at)}
                    </span>
                  )}
                </span>
                <span className="sr-only">{i.done ? 'done' : 'not done'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ---- Details ------------------------------------------------------------------------

function DetailsDialog({ part, userId, profile: p, onClose }: { part: 'personal' | 'job' | 'bank'; userId: string; profile: EmployeeProfile; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const fields = {
    personal: ['date_of_birth', 'blood_group', 'personal_email', 'address', 'emergency_name', 'emergency_relation', 'emergency_phone'],
    job: ['employee_code', 'designation', 'department', 'employment_type', 'date_of_joining', 'probation_ends_on', 'shift_id'],
    bank: ['bank_name', 'bank_account', 'ifsc', 'pan', 'uan', 'esi_no'],
  }[part] as (keyof EmployeeProfile)[];
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((k) => [k, String(p[k] ?? '')])));
  // Working days come from the shift unless this person has days of their own.
  const [own, setOwn] = useState(p.weekly_offs != null);
  const [tracked, setTracked] = useState(p.track_attendance ?? true);
  const [offs, setOffs] = useState<number[]>(p.weekly_offs ?? shiftOf(lookups?.shifts, p.shift?.id)?.weekly_offs ?? [7]);
  const m = useApiMutation(() => api.put(`/hr/employees/${userId}`, { ...Object.fromEntries(fields.map((k) => [k, form[k]?.trim() || null])), ...(part === 'job' ? { weekly_offs: own ? offs : null, track_attendance: tracked } : {}) }), {
    invalidate: [['hr', 'employee', userId], ['hr-employees']],
    toastValidation: false,
    onSuccess: onClose,
  });
  const e = (n: string) => fieldError(m.error, n);
  const set = (k: string, v: string) => setForm((s) => ({ ...s, [k]: v }));
  const text = (k: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string } = {}) => {
    const { hint, className, ...rest } = props;
    return (
      <Field label={label} error={e(k)} hint={hint} className={className}>
        <Input value={form[k]} onChange={(ev) => set(k, ev.target.value)} {...rest} />
      </Field>
    );
  };
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={{ personal: 'Personal details', job: 'Job details', bank: 'Bank & statutory' }[part]}
      description={part === 'personal' ? 'Name, mobile and work email are part of the login: change them with “Edit login & roles”.' : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate(undefined)}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {part === 'personal' && (
          <>
            {text('date_of_birth', 'Date of birth', { type: 'date', max: today() })}
            <Field label="Blood group" error={e('blood_group')}>
              <Select value={form.blood_group} onChange={(ev) => set('blood_group', ev.target.value)}>
                <option value="">—</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
            </Field>
            {text('personal_email', 'Personal email', { type: 'email', maxLength: 150, className: 'sm:col-span-2' })}
            <Field label="Address" error={e('address')} className="sm:col-span-2">
              <Textarea rows={2} maxLength={500} value={form.address} onChange={(ev) => set('address', ev.target.value)} />
            </Field>
            {text('emergency_name', 'Emergency contact', { maxLength: 100 })}
            {text('emergency_relation', 'Relation', { maxLength: 50, placeholder: 'e.g. Wife, father' })}
            {text('emergency_phone', 'Their phone', { inputMode: 'tel', maxLength: 20 })}
          </>
        )}
        {part === 'job' && (
          <>
            {text('employee_code', 'Employee code', { maxLength: 30 })}
            {text('designation', 'Designation', { maxLength: 100 })}
            {text('department', 'Department', { maxLength: 100 })}
            <Field label="Employment" error={e('employment_type')}>
              <Select value={form.employment_type} onChange={(ev) => set('employment_type', ev.target.value)}>
                <option value="">—</option>
                {Object.entries(EMPLOYMENT).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            {text('date_of_joining', 'Joining date', { type: 'date', hint: 'Days before it are not paid.' })}
            {text('probation_ends_on', 'Probation ends', { type: 'date' })}
            <Field label="Shift" error={e('shift_id')} hint="Their working hours and working days.">
              <Select value={form.shift_id} onChange={(ev) => set('shift_id', ev.target.value)}>
                <option value="">{lookups?.shifts?.some((s) => s.is_default) ? 'Company default' : 'No shift'}</option>
                {lookups?.shifts?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.start_time}–{s.end_time})
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Working days" error={e('weekly_offs')}>
              {(() => {
                const shiftOffs = shiftOf(lookups?.shifts, form.shift_id ? Number(form.shift_id) : undefined)?.weekly_offs ?? [7];
                return (
                  <div className="space-y-2">
                    <Select
                      aria-label="Working days"
                      value={own ? 'own' : 'shift'}
                      onChange={(ev) => {
                        setOwn(ev.target.value === 'own');
                        setOffs(shiftOffs);
                      }}
                    >
                      <option value="shift">Same as their shift ({workingDaysLabel(shiftOffs)})</option>
                      <option value="own">Different days for this person</option>
                    </Select>
                    {own && <WorkingDaysPicker offs={offs} onChange={setOffs} />}
                  </div>
                );
              })()}
            </Field>
            <div className="sm:col-span-2">
              <Checkbox
                checked={!tracked}
                onChange={(v) => setTracked(!v)}
                label="Doesn’t punch in (attendance not tracked)"
                description="For owners or managers who don’t punch. Payroll pays them for every working day unless they are on leave."
              />
            </div>
          </>
        )}
        {part === 'bank' && (
          <>
            {text('bank_name', 'Bank', { maxLength: 100 })}
            {text('bank_account', 'Account number', { maxLength: 40, inputMode: 'numeric' })}
            {text('ifsc', 'IFSC', { maxLength: 20, placeholder: 'SBIN0001234' })}
            {text('pan', 'PAN', { maxLength: 20, placeholder: 'ABCDE1234F' })}
            {text('uan', 'UAN (PF)', { maxLength: 30, inputMode: 'numeric', hint: '12 digits' })}
            {text('esi_no', 'ESI number', { maxLength: 30 })}
          </>
        )}
      </div>
    </Modal>
  );
}

// ---- Salary -------------------------------------------------------------------------

function SalaryTab({ userId, d, onEdit }: { userId: string; d: Detail; onEdit: () => void }) {
  const p = d.profile;
  const drop = useApiMutation((rev: number) => api.delete(`/hr/employees/${userId}/salary/${rev}`), { invalidate: [['hr', 'employee', userId]] });
  const earnings = (p.components ?? []).filter((c) => c.type === 'earning');
  const cuts = (p.components ?? []).filter((c) => c.type === 'deduction');
  const cut = cuts.reduce((a, c) => a + c.amount, 0);
  const listed = earnings.reduce((a, c) => a + c.amount, 0);
  const row = (name: string, amount: number, key: string, percent?: number | null) => (
    <li key={key} className="flex justify-between gap-3 py-1.5 text-sm">
      <span className="text-slate-700">
        {name}
        {percent ? <span className="text-xs text-slate-500"> · {percent}%</span> : null}
      </span>
      <span className="tabular-nums">{money(amount)}</span>
    </li>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="space-y-6 lg:col-span-3">
        <Card
          title="Salary now"
          actions={
            <Button size="sm" icon={<IndianRupee className="h-4 w-4" />} onClick={onEdit}>
              {p.monthly_salary ? 'Change salary' : 'Set salary'}
            </Button>
          }
        >
          {!p.monthly_salary ? (
            <EmptyState title="No salary set" message="They are left out of payroll until you set one." />
          ) : (
            <>
              <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Earnings</p>
                  <ul className="divide-y divide-slate-100">
                    {row(p.basic_salary != null || !listed ? 'Basic pay' : 'Basic and other', p.basic_salary ?? p.monthly_salary - listed, 'basic')}
                    {earnings.map((c, i) => row(c.name, c.amount, `e${i}`, c.percent))}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Deductions</p>
                  {cuts.length ? <ul className="divide-y divide-slate-100">{cuts.map((c, i) => row(c.name, c.amount, `d${i}`, c.percent))}</ul> : <p className="py-1.5 text-sm text-slate-500">None</p>}
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
                {(
                  [
                    ['Gross', p.monthly_salary],
                    ['Deductions', cut],
                    ['Take-home, full month', p.monthly_salary - cut],
                  ] as const
                ).map(([l, v]) => (
                  <div key={l}>
                    <dt className="text-xs text-slate-500">{l}</dt>
                    <dd className="font-semibold tabular-nums">{money(v)}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </Card>
        <Card title="Payslips" padded={false}>
          {d.payslips.length ? (
            <ul className="divide-y divide-slate-100">
              {d.payslips.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div>
                    <Link to={`/hr/payroll/${s.payroll_run_id}/payslips/${s.id}`} className="font-medium text-brand-700 hover:underline">
                      {s.run && monthName(s.run.month)}
                    </Link>
                    {s.lop_days > 0 && <p className="text-xs text-slate-500">{num(s.lop_days)} days without pay</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge tone={RUN_TONE[(s.run?.status ?? 'draft') as keyof typeof RUN_TONE]}>{s.run?.status}</Badge>
                    <span className="font-semibold tabular-nums">{money(s.net_pay)}</span>
                    <Button size="sm" variant="ghost" aria-label="Download payslip" onClick={() => download(`/hr/payslips/${s.id}/pdf`, `payslip-${s.run?.month}.pdf`).catch((err) => toast.error(err.message))}>
                      <Download className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No payslips yet" />
          )}
        </Card>
      </div>
      <Card title="Salary history" className="self-start lg:col-span-2" padded={false}>
        {d.revisions.length ? (
          <ol className="divide-y divide-slate-100">
            {d.revisions.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">
                    {r.effective_from < '2001' ? 'Starting salary' : `From ${monthName(r.effective_from.slice(0, 7))}`} {!r.applied && <Badge tone="blue">Planned</Badge>}
                  </p>
                  <p className="text-xs text-slate-500">{[r.reason, r.creator?.name].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums">{money(r.monthly_salary)}</p>
                  {!r.applied && (
                    <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => drop.mutate(r.id)}>
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="px-5 py-4 text-sm text-slate-500">Each change is kept here with the month it starts.</p>
        )}
      </Card>
    </div>
  );
}

// ---- Documents ----------------------------------------------------------------------

function Documents({ userId, d }: { userId: string; d: Detail }) {
  const [adding, setAdding] = useState<string | null>(null);
  const [removing, setRemoving] = useState<EmployeeDocument | null>(null);
  const del = useApiMutation((doc: number) => api.delete(`/hr/employees/${userId}/documents/${doc}`), { invalidate: [['hr', 'employee', userId]], onSuccess: () => setRemoving(null) });
  const have = new Set(d.documents.map((x) => x.type));
  const leaving = d.profile.stage === 'notice' || d.profile.stage === 'exited';
  const wanted = (leaving ? ['resignation', 'relieving_letter'] : ['photo', 'aadhaar', 'pan', 'bank_proof', 'offer_letter']).filter((x) => !have.has(x));
  const path = (doc: EmployeeDocument) => `/hr/employees/${userId}/documents/${doc.id}`;
  return (
    <Card
      padded={false}
      title="Documents"
      actions={
        <Button size="sm" icon={<FileUp className="h-4 w-4" />} onClick={() => setAdding('')}>
          Add document
        </Button>
      }
    >
      {wanted.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm">
          <span className="text-slate-500">Still missing:</span>
          {wanted.map((w) => (
            <button key={w} type="button" onClick={() => setAdding(w)} className="rounded-full border border-dashed border-slate-400 px-3 py-1 text-slate-700 hover:border-brand-600 hover:text-brand-800">
              + {d.document_types[w]}
            </button>
          ))}
        </div>
      )}
      {d.documents.length ? (
        <ul className="divide-y divide-slate-100">
          {d.documents.map((doc) => {
            const left = daysFromToday(doc.expires_on);
            return (
              <li key={doc.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {doc.title || doc.type_label} {left !== null && left <= 30 && <Badge tone={left < 0 ? 'red' : 'amber'}>{left < 0 ? 'Expired' : 'Expires soon'}</Badge>}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {doc.title ? `${doc.type_label} · ` : ''}
                    {doc.filename} · {Math.max(1, Math.round(doc.size / 1024))} KB · {date(doc.created_at)}
                    {doc.expires_on && ` · valid till ${date(doc.expires_on)}`}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {/^(image\/|application\/pdf)/.test(doc.mime ?? '') && (
                    <Button size="sm" variant="ghost" aria-label={`View ${doc.type_label}`} onClick={() => openFile(path(doc)).catch((err) => toast.error(err.message))}>
                      <Eye className="h-4 w-4" />
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" aria-label={`Download ${doc.type_label}`} onClick={() => download(path(doc), doc.filename).catch((err) => toast.error(err.message))}>
                    <Download className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" aria-label={`Delete ${doc.type_label}`} onClick={() => setRemoving(doc)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No documents yet" message="ID proof, offer letter, certificates… Only payroll staff can open them." />
      )}
      {adding !== null && <UploadDialog userId={userId} types={d.document_types} initial={adding} onClose={() => setAdding(null)} />}
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} title={`Delete ${removing?.title || removing?.type_label}?`} message="The file is deleted for good." confirmLabel="Delete" loading={del.isPending} onConfirm={() => removing && del.mutate(removing.id)} />
    </Card>
  );
}

function UploadDialog({ userId, types, initial, onClose }: { userId: string; types: Record<string, string>; initial: string; onClose: () => void }) {
  const [form, setForm] = useState({ type: initial, title: '', expires_on: '' });
  const [file, setFile] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const tooBig = !!file && file.size > 10 * 1024 * 1024;
  const m = useApiMutation(
    () => {
      const body = new FormData();
      body.append('file', file!);
      Object.entries(form).forEach(([k, v]) => v && body.append(k, v));
      return api.post(`/hr/employees/${userId}/documents`, body);
    },
    { invalidate: [['hr', 'employee', userId]], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title="Add document"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!file || tooBig || !form.type || (form.type === 'other' && !form.title.trim())} onClick={() => m.mutate(undefined)}>
            Upload
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Document" required error={e('type')}>
          <Select value={form.type} onChange={(ev) => setForm({ ...form, type: ev.target.value })}>
            <option value="">Choose</option>
            {Object.entries(types).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Title" required={form.type === 'other'} error={e('title')}>
          <Input value={form.title} maxLength={100} onChange={(ev) => setForm({ ...form, title: ev.target.value })} />
        </Field>
        <Field label="File" required className="sm:col-span-2" error={tooBig ? 'The file is over 10 MB.' : e('file')} hint="PDF, photo or Word file, up to 10 MB.">
          <input ref={picker} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" onChange={(ev) => setFile(ev.target.files?.[0] ?? null)} />
          <button type="button" onClick={() => picker.current?.click()} className="w-full truncate rounded-lg border-2 border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-600 hover:border-brand-500">
            {file ? file.name : 'Choose a file'}
          </button>
        </Field>
        <Field label="Valid till" error={e('expires_on')} hint="You are reminded on the Employees page a month before.">
          <Input type="date" value={form.expires_on} onChange={(ev) => setForm({ ...form, expires_on: ev.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

// ---- Joining and leaving ------------------------------------------------------------

function ExitDialog({ profile: p, name, m, onClose }: { profile: EmployeeProfile; name: string; m: StageMutation; onClose: () => void }) {
  const [form, setForm] = useState({ exit_type: p.exit_type ?? 'resigned', resigned_on: p.resigned_on ?? today(), date_of_leaving: p.date_of_leaving ?? '', exit_reason: p.exit_reason ?? '' });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title={`${name} is leaving`}
      description="They keep working and keep their login until you complete the exit. Payroll pays them up to the last working day."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!form.date_of_leaving} onClick={() => m.mutate({ action: 'start_exit', ...form, resigned_on: form.exit_type === 'resigned' ? form.resigned_on || null : null, exit_reason: form.exit_reason || null })}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Why" required error={e('exit_type')}>
          <Select value={form.exit_type} onChange={(ev) => setForm({ ...form, exit_type: ev.target.value })}>
            {Object.entries(EXIT_TYPES).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        {form.exit_type === 'resigned' && (
          <Field label="Resigned on" error={e('resigned_on')}>
            <Input type="date" value={form.resigned_on} onChange={(ev) => setForm({ ...form, resigned_on: ev.target.value })} />
          </Field>
        )}
        <Field label="Last working day" required error={e('date_of_leaving')}>
          <Input type="date" value={form.date_of_leaving} onChange={(ev) => setForm({ ...form, date_of_leaving: ev.target.value })} />
        </Field>
        <Field label="Note" className="sm:col-span-2" error={e('exit_reason')}>
          <Textarea rows={2} maxLength={500} value={form.exit_reason} onChange={(ev) => setForm({ ...form, exit_reason: ev.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function CompleteExit({ d, m, onClose }: { d: Detail; m: StageMutation; onClose: () => void }) {
  const open = d.checklist.filter((i) => i.blocks && !i.done);
  const other = d.checklist.filter((i) => !i.blocks && !i.done);
  const [force, setForce] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Complete ${d.user.name}’s exit`}
      description="Their login is switched off and they leave the employee list. Jobs, payslips and documents are kept."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={m.isPending} disabled={open.length > 0 && !force} onClick={() => m.mutate({ action: 'complete_exit', force })}>
            Complete exit
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        {open.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
            <p className="font-medium">Not settled yet</p>
            <ul className="mt-1 list-disc pl-5">
              {open.map((i) => (
                <li key={i.key}>
                  {i.label}
                  {i.detail && `: ${i.detail}`}
                </li>
              ))}
            </ul>
          </div>
        )}
        {other.length > 0 && <p className="text-slate-600">Also not ticked: {other.map((i) => i.label).join(', ')}.</p>}
        {!open.length && !other.length && <p className="text-emerald-700">Everything on the checklist is done.</p>}
        {open.length > 0 && <Checkbox checked={force} onChange={setForce} label="Complete it anyway" description="What is open stays open and has to be settled separately." />}
      </div>
    </Modal>
  );
}

function JoinDialog({ title, open, action, joined, m, onClose }: { title: string; open: string[]; action: 'activate' | 'rejoin'; joined: string | null; m: StageMutation; onClose: () => void }) {
  const [day, setDay] = useState(joined ?? today());
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!day} onClick={() => m.mutate({ action, date_of_joining: day })}>
            {action === 'activate' ? 'Mark as active' : 'Start onboarding'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Joining date" required error={fieldError(m.error, 'date_of_joining')} hint="Salary is paid from this day.">
          <Input type="date" value={day} onChange={(ev) => setDay(ev.target.value)} />
        </Field>
        {open.length > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Still missing: {open.join(', ')}. You can add these later.</p>}
      </div>
    </Modal>
  );
}

/** A person's shift: their own if they have one, else the company default. */
function shiftOf<T extends { id: number; is_default: boolean }>(shifts: T[] | undefined, id: number | undefined): T | undefined {
  return shifts?.find((x) => x.id === id) ?? shifts?.find((x) => x.is_default);
}
