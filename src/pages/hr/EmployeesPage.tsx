import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { FileSpreadsheet, FileText, FileWarning, UserPlus } from 'lucide-react';
import { api, download, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation, useListQuery, useLookups } from '@/lib/hooks';
import { date, daysFromToday, money, relative, today } from '@/lib/format';
import { ROLE_SUMMARY, STAFF_ROLES, type EmployeeProfile, type EmployeeStage, type Role, type StaffUser } from '@/lib/types';
import { Avatar, Badge, Button, Card, DataTable, EmptyState, Field, FilterBar, Input, Modal, PageHeader, Pagination, SearchInput, Select, StatCard, Tabs, toast } from '@/components/ui';
import { StatusBadge } from '@/components/domain';
import { Hint } from '@/components/tutorial';
import { DutyBadge, LoginActions, RoleBadges, roleBody, RoleExtras } from '@/pages/users/userParts';
import { EMPLOYMENT, STAGE, StageBadge } from './employeeParts';

interface Employee {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  extra_roles: Role[] | null;
  status: string;
  punch_status: StaffUser['punch_status'];
  last_login_at: string | null;
  service_locations: { id: number; name: string }[];
  stage: EmployeeStage;
  branch: string | null;
  profile: EmployeeProfile | null;
  advance_outstanding: number;
}

interface Expiring { user_id: number; name: string; type_label: string; expires_on: string }

/** Everyone who works here, by where they are: joining, working, on notice or gone. A row opens their page. */
export default function EmployeesPage() {
  const { t } = useTranslation();
  const { can } = useAuth();
  const navigate = useNavigate();
  const list = useListQuery<Employee>('hr-employees', '/hr/employees', { stage: 'current' });
  const [adding, setAdding] = useState(false);
  const f = list.filters;
  const stages = (list.data?.meta.stages ?? {}) as Partial<Record<EmployeeStage, number>>;
  const expiring = (list.data?.meta.expiring_documents ?? []) as Expiring[];
  const working = (stages.onboarding ?? 0) + (stages.active ?? 0) + (stages.notice ?? 0);
  // The file follows what's on screen: the same search, role, sign-in status and stage.
  const exportAs = (format: 'xlsx' | 'pdf') => {
    const query = new URLSearchParams({ format, ...Object.fromEntries(Object.entries(f).filter(([k, v]) => v && k !== 'page')) });
    download(`/hr/employees/export?${query}`, `employees.${format}`).catch((err) => toast.error(err.message));
  };

  return (
    <>
      <PageHeader
        title="Employees"
        description="Everyone’s details, salary and documents, from joining to leaving. Payroll is worked out from these."
        actions={
          <>
            <Button variant="secondary" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => exportAs('xlsx')}>
              Excel
            </Button>
            <Button variant="secondary" icon={<FileText className="h-4 w-4" />} onClick={() => exportAs('pdf')}>
              PDF
            </Button>
            {can('users.manage') && (
              <Hint text="Adds the person with a login, starts their onboarding and opens their page, where you add documents, bank details and salary.">
                <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setAdding(true)}>
                  Add employee
                </Button>
              </Hint>
            )}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-3 gap-3">
        <StatCard label="Working here" value={list.data ? working : '–'} tone="green" onClick={() => list.setFilter('stage', 'current')} />
        <StatCard label="Onboarding" value={stages.onboarding ?? '–'} tone="violet" onClick={() => list.setFilter('stage', 'onboarding')} />
        <StatCard label="On notice" value={stages.notice ?? '–'} tone={stages.notice ? 'amber' : 'slate'} onClick={() => list.setFilter('stage', 'notice')} />
      </div>
      {expiring.length > 0 && (
        <div className="mb-4 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <FileWarning className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">Documents that need renewing</p>
            <ul className="mt-1 space-y-0.5">
              {expiring.slice(0, 5).map((d, i) => (
                <li key={i}>
                  <Link to={`/hr/employees/${d.user_id}?tab=documents`} className="font-medium underline-offset-2 hover:underline">
                    {d.name}
                  </Link>
                  : {d.type_label} {(daysFromToday(d.expires_on) ?? 0) < 0 ? 'expired' : 'expires'} {date(d.expires_on)}
                </li>
              ))}
              {expiring.length > 5 && <li>and {expiring.length - 5} more</li>}
            </ul>
          </div>
        </div>
      )}
      <Card padded={false}>
        <Tabs
          className="px-3"
          value={(f.stage ?? 'current') as string}
          onChange={(v) => list.setFilter('stage', v)}
          tabs={[{ value: 'current', label: 'Everyone here', count: list.data ? working : undefined }, ...(Object.keys(STAGE) as EmployeeStage[]).map((s) => ({ value: s as string, label: STAGE[s].label, count: stages[s] }))]}
        />
        <FilterBar>
          <SearchInput value={f.search ?? ''} onChange={(v) => list.setFilter('search', v)} placeholder="Name, email, phone, code or designation" className="sm:w-72" />
          <Select value={f.role ?? ''} onChange={(e) => list.setFilter('role', e.target.value)} className="sm:w-44" aria-label="Role">
            <option value="">All roles</option>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </Select>
          <Select value={f.status ?? ''} onChange={(e) => list.setFilter('status', e.target.value)} className="sm:w-48" aria-label="Sign-in status">
            <option value="">Any sign-in status</option>
            <option value="active">Can sign in</option>
            <option value="invited">Invited, not joined yet</option>
          </Select>
        </FilterBar>
        <DataTable
          rows={list.data?.data}
          loading={list.isFetching}
          onRowClick={(e) => navigate(`/hr/employees/${e.id}`)}
          empty={<EmptyState title="Nobody here" message="Try another tab, or clear the search." />}
          columns={[
            {
              key: 'n',
              header: 'Employee',
              render: (e) => (
                <div className="flex items-center gap-3">
                  <Avatar name={e.name} />
                  <div>
                    <p className="font-medium text-slate-900">{e.name}</p>
                    <p className="text-xs text-slate-500">
                      {e.profile?.employee_code && `${e.profile.employee_code} · `}
                      {e.profile?.designation}
                    </p>
                    <p className="text-xs text-slate-500">{[e.phone, e.email].filter(Boolean).join(' · ')}</p>
                  </div>
                </div>
              ),
            },
            { key: 'r', header: 'Role', render: (e) => <RoleBadges role={e.role} extra={e.extra_roles} /> },
            {
              key: 'b',
              header: 'Branch / areas',
              hideOnMobile: true,
              render: (e) => (
                <div>
                  <p>{e.branch ?? '—'}</p>
                  {!!e.service_locations?.length && <p className="max-w-[14rem] truncate text-xs text-slate-500">{e.service_locations.map((l) => l.name).join(', ')}</p>}
                </div>
              ),
            },
            {
              key: 'st',
              header: 'Status',
              render: (e) => (
                <div className="space-y-1">
                  <div className="flex flex-wrap gap-1">
                    <StageBadge stage={e.stage} />
                    {e.status === 'invited' && <StatusBadge status={e.status} />}
                    {e.role === 'technician' && e.status === 'active' && <DutyBadge status={e.punch_status} />}
                  </div>
                  {e.profile?.date_of_joining && <p className="whitespace-nowrap text-xs text-slate-500">Joined {date(e.profile.date_of_joining)}</p>}
                  <p className="whitespace-nowrap text-xs text-slate-500">{e.last_login_at ? `Signed in ${relative(e.last_login_at)}` : 'Never signed in'}</p>
                </div>
              ),
            },
            {
              key: 's',
              header: 'Monthly salary',
              className: 'text-right tabular-nums',
              headerClassName: 'text-right',
              render: (e) => (
                <>
                  {e.profile?.monthly_salary ? money(e.profile.monthly_salary) : e.stage === 'exited' ? '—' : <Badge tone="amber">Not set</Badge>}
                  {e.advance_outstanding > 0 && <p className="text-xs text-amber-800">Owes advance {money(e.advance_outstanding)}</p>}
                </>
              ),
            },
            ...(can('users.manage')
              ? [
                  {
                    key: 'x',
                    header: '',
                    className: 'text-right',
                    render: (e: Employee) => (
                      <div className="flex justify-end" onClick={(ev) => ev.stopPropagation()}>
                        <LoginActions user={e} exited={e.profile?.stage === 'exited'} />
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
        <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
      </Card>
      {adding && <AddEmployee onClose={() => setAdding(false)} onDone={(id) => navigate(`/hr/employees/${id}`)} />}
    </>
  );
}

const JOB = ['designation', 'department', 'employment_type', 'employee_code', 'date_of_joining'] as const;

function AddEmployee({ onClose, onDone }: { onClose: () => void; onDone: (id: number) => void }) {
  const { t } = useTranslation();
  const { data: lookups } = useLookups();
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'technician' as Role, branch_id: '', designation: '', department: '', employment_type: 'full_time', employee_code: '', date_of_joining: today() });
  const [extraRoles, setExtraRoles] = useState<Role[]>([]);
  const [locationIds, setLocationIds] = useState<number[]>([]);
  // The login is made first; if the job details are then refused, saving again must not make a second one.
  const [createdId, setCreatedId] = useState<number | null>(null);
  const set = (k: keyof typeof form, v: string) => setForm((s) => ({ ...s, [k]: v }));
  const m = useApiMutation(
    async () => {
      let id = createdId;
      if (!id) {
        const r = await api.post<Envelope<StaffUser>>('/users', { name: form.name.trim(), email: form.email.trim(), phone: form.phone || null, branch_id: form.branch_id || null, ...roleBody(form.role, extraRoles, locationIds) });
        id = r.data.id;
        setCreatedId(id);
      }
      await api.put(`/hr/employees/${id}`, Object.fromEntries(JOB.map((k) => [k, form[k] || null])));
      await api.post(`/hr/employees/${id}/stage`, { action: 'onboard' });
      return id;
    },
    {
      invalidate: [['hr-employees'], ['users'], ['staff-options']],
      toastValidation: false,
      onSuccess: (id) => {
        toast.success(`${form.name} added. Their invitation is on its way.`);
        onDone(id);
      },
    },
  );
  const e = (n: string) => fieldError(m.error, n);
  const text = (k: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & { required?: boolean; hint?: string } = {}) => {
    const { required, hint, ...rest } = props;
    return (
      <Field label={label} required={required} error={e(k)} hint={hint}>
        <Input value={form[k]} onChange={(ev) => set(k, ev.target.value)} {...rest} />
      </Field>
    );
  };
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title="Add employee"
      description="Creates their login and starts onboarding. Documents, bank details and salary come next, on their page."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!form.name.trim() || !form.email.trim()} onClick={() => m.mutate(undefined)}>
            Add and open
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {text('name', 'Full name', { required: true, maxLength: 100, disabled: !!createdId })}
        {text('email', 'Email', { required: true, type: 'email', hint: 'They get an invitation to set their password.', disabled: !!createdId })}
        {text('phone', 'Mobile', { inputMode: 'tel', maxLength: 20, disabled: !!createdId })}
        <Field label="Role" required error={e('role')} hint={ROLE_SUMMARY[form.role as keyof typeof ROLE_SUMMARY]}>
          <Select value={form.role} disabled={!!createdId} onChange={(ev) => set('role', ev.target.value)}>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </Select>
        </Field>
        {!createdId && <RoleExtras role={form.role} extraRoles={extraRoles} onExtraRoles={setExtraRoles} locationIds={locationIds} onLocationIds={setLocationIds} error={e} />}
        {text('designation', 'Designation', { maxLength: 100, placeholder: 'e.g. Senior technician' })}
        {text('department', 'Department', { maxLength: 100 })}
        <Field label="Employment" error={e('employment_type')}>
          <Select value={form.employment_type} onChange={(ev) => set('employment_type', ev.target.value)}>
            {Object.entries(EMPLOYMENT).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Branch" error={e('branch_id')}>
          <Select value={form.branch_id} disabled={!!createdId} onChange={(ev) => set('branch_id', ev.target.value)}>
            <option value="">—</option>
            {lookups?.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        {text('employee_code', 'Employee code', { maxLength: 30 })}
        {text('date_of_joining', 'Joining date', { type: 'date' })}
      </div>
    </Modal>
  );
}
