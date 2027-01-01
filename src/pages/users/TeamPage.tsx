import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation, useListQuery, useLookups } from '@/lib/hooks';
import { relative } from '@/lib/format';
import { ROLE_SUMMARY, STAFF_ROLES, type StaffUser } from '@/lib/types';
import { Avatar, Button, Card, DataTable, EmptyState, Field, FilterBar, Input, Modal, PageHeader, Pagination, SearchInput, Select } from '@/components/ui';
import { StatusBadge } from '@/components/domain';
import { Hint } from '@/components/tutorial';
import { DutyBadge, LoginActions, RoleBadges, roleBody, RoleExtras } from './userParts';

export default function TeamPage() {
  const { t } = useTranslation();
  const { can, user: me } = useAuth();
  const navigate = useNavigate();
  const manage = can('users.manage');
  const list = useListQuery<StaffUser>('users', '/users');
  const [editing, setEditing] = useState<StaffUser | 'new' | null>(null);
  const f = list.filters;

  return (
    <>
      <PageHeader
        title="Employees"
        description="Office staff and field technicians. Access is controlled by role."
        actions={
          manage && (
            <Hint text="Adds a person with a role (admin, coordinator, accountant, head engineer, HR executive, store keeper, service tracker or technician) and emails them an invitation to set their own password. Until they accept, you can resend it from the list.">
              <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setEditing('new')}>
                Add team member
              </Button>
            </Hint>
          )
        }
      />
      <Card padded={false}>
        <FilterBar>
          <SearchInput value={f.search ?? ''} onChange={(v) => list.setFilter('search', v)} placeholder="Name, email or phone" className="sm:w-64" />
          <Select value={f.role ?? ''} onChange={(e) => list.setFilter('role', e.target.value)} className="sm:w-44" aria-label="Role">
            <option value="">All roles</option>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </Select>
          <Select value={f.status ?? ''} onChange={(e) => list.setFilter('status', e.target.value)} className="sm:w-36" aria-label="Status">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="invited">Invited</option>
            <option value="inactive">Inactive</option>
          </Select>
        </FilterBar>
        <DataTable
          rows={list.data?.data}
          loading={list.isFetching}
          onRowClick={(u) => navigate(`/team/${u.id}`)}
          empty={<EmptyState title="No team members" />}
          columns={[
            {
              key: 'name',
              header: 'Name',
              render: (u) => (
                <div className="flex items-center gap-3">
                  <Avatar name={u.name} />
                  <div>
                    <p className="font-medium text-slate-900">{u.name} {u.id === me?.id && <span className="text-xs text-slate-400">(you)</span>}</p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </div>
                </div>
              ),
            },
            {
              key: 'role',
              header: 'Role',
              render: (u) => <RoleBadges role={u.role} extra={u.extra_roles} />,
            },
            { key: 'phone', header: 'Phone', hideOnMobile: true, render: (u) => u.phone ?? '—' },
            {
              key: 'branch',
              header: 'Branch / areas',
              hideOnMobile: true,
              render: (u) => (
                <div>
                  <p>{u.branch?.name ?? '—'}</p>
                  {!!u.service_locations?.length && <p className="max-w-[14rem] truncate text-xs text-slate-500">{u.service_locations.map((l) => l.name).join(', ')}</p>}
                </div>
              ),
            },
            { key: 'duty', header: 'Duty', hideOnMobile: true, render: (u) => (u.role === 'technician' ? <DutyBadge status={u.punch_status} /> : '—') },
            { key: 'last', header: 'Last sign-in', hideOnMobile: true, render: (u) => (u.last_login_at ? relative(u.last_login_at) : 'Never') },
            { key: 'status', header: 'Status', render: (u) => <StatusBadge status={u.status} /> },
            ...(manage
              ? [
                  {
                    key: 'actions',
                    header: '',
                    className: 'text-right',
                    render: (u: StaffUser) => (
                      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <LoginActions user={u} />
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
        <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
      </Card>

      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export function UserDialog({ user, onClose }: { user: StaffUser | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { data: lookups } = useLookups();
  const [form, setForm] = useState({ name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '', role: user?.role ?? 'technician', branch_id: String(user?.branch_id ?? '') });
  const [locationIds, setLocationIds] = useState<number[]>(user?.service_locations?.map((l) => l.id) ?? []);
  const [extraRoles, setExtraRoles] = useState<StaffUser['role'][]>(user?.extra_roles ?? []);
  const m = useApiMutation(
    () => {
      const body = {
        ...form,
        phone: form.phone || null,
        branch_id: form.branch_id || null,
        ...roleBody(form.role, extraRoles, locationIds),
      };
      return user ? api.patch(`/users/${user.id}`, body) : api.post('/users', body);
    },
    { invalidate: [['users'], ['staff-options'], ['master'], ['hr-employees'], ['hr', 'employee']], toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Modal
      open
      onClose={onClose}
      title={user ? 'Edit team member' : 'Add team member'}
      description={user ? undefined : 'They receive an email invitation to set their own password.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate(undefined)}>
            {user ? 'Save changes' : 'Send invitation'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" required error={e('name')} className="sm:col-span-2">
          <Input value={form.name} onChange={(ev) => setForm({ ...form, name: ev.target.value })} />
        </Field>
        <Field label="Email" required error={e('email')}>
          <Input type="email" value={form.email} onChange={(ev) => setForm({ ...form, email: ev.target.value })} />
        </Field>
        <Field label="Mobile" error={e('phone')} hint="Technicians can sign in to the app with this number.">
          <Input value={form.phone} onChange={(ev) => setForm({ ...form, phone: ev.target.value })} inputMode="tel" />
        </Field>
        <Field label="Role" required error={e('role')} hint={ROLE_SUMMARY[form.role]}>
          <Select value={form.role} onChange={(ev) => setForm({ ...form, role: ev.target.value as StaffUser['role'] })}>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Branch" error={e('branch_id')}>
          <Select value={form.branch_id} onChange={(ev) => setForm({ ...form, branch_id: ev.target.value })}>
            <option value="">—</option>
            {lookups?.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <RoleExtras role={form.role} extraRoles={extraRoles} onExtraRoles={setExtraRoles} locationIds={locationIds} onLocationIds={setLocationIds} error={e} />
        <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 sm:col-span-2">
          <strong>Coordinator:</strong> creates & assigns jobs. <strong>Accountant:</strong> invoices, cash close, inventory & financial reports. <strong>Technician:</strong> executes visits in the field app.{' '}
          <strong>Company Admin:</strong> everything, including settings and users.
        </p>
      </div>
    </Modal>
  );
}
