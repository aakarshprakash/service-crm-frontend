import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, MailPlus, MessageCircle, Phone } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useApiMutation, useLookups } from '@/lib/hooks';
import { ROLE_SUMMARY, STAFF_ROLES, type Role, type StaffUser } from '@/lib/types';
import { Badge, Button, ConfirmDialog, Field } from '@/components/ui';

type Login = Pick<StaffUser, 'id' | 'name'> & { status: string };

/** The main role, and any extra roles beside it. */
export function RoleBadges({ role, extra }: { role: Role; extra?: Role[] | null }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={role === 'technician' ? 'blue' : role === 'admin' ? 'violet' : 'slate'}>{t(`role.${role}`)}</Badge>
      {extra?.map((r) => (
        <span key={r} className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-xs font-normal text-slate-600" title="Extra role">
          + {t(`role.${r}`)}
        </span>
      ))}
    </span>
  );
}

export function DutyBadge({ status }: { status: StaffUser['punch_status'] }) {
  return (
    <Badge tone={status === 'in' ? 'green' : 'slate'} dot>
      {status === 'in' ? 'On duty' : 'Off duty'}
    </Badge>
  );
}

function Chip({ on, title, onClick, children }: { on: boolean; title?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
    >
      {children}
    </button>
  );
}

const flip = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

/** What depends on the main role: extra roles for office staff, the areas covered for a technician. */
export function RoleExtras({
  role,
  extraRoles,
  onExtraRoles,
  locationIds,
  onLocationIds,
  error,
}: {
  role: Role;
  extraRoles: Role[];
  onExtraRoles: (roles: Role[]) => void;
  locationIds: number[];
  onLocationIds: (ids: number[]) => void;
  error: (field: string) => string | undefined;
}) {
  const { t } = useTranslation();
  const { data: lookups } = useLookups();
  const locations = lookups?.service_locations ?? [];
  if (role !== 'technician') {
    return (
      <Field label="Extra roles" className="sm:col-span-2" error={error('extra_roles') ?? error('extra_roles.0')} hint="Adds what those roles can do. The main role still decides their home page.">
        <div className="flex flex-wrap gap-2">
          {STAFF_ROLES.filter((r) => r !== 'technician' && r !== role).map((r) => (
            <Chip key={r} on={extraRoles.includes(r)} title={ROLE_SUMMARY[r]} onClick={() => onExtraRoles(flip(extraRoles, r))}>
              {t(`role.${r}`)}
            </Chip>
          ))}
        </div>
      </Field>
    );
  }
  return (
    <Field label="Service locations covered" className="sm:col-span-2" error={error('service_location_ids')} hint="New jobs in these areas can be auto-assigned to this technician.">
      {locations.length ? (
        <div className="flex flex-wrap gap-2">
          {locations.map((l) => (
            <Chip key={l.id} on={locationIds.includes(l.id)} onClick={() => onLocationIds(flip(locationIds, l.id))}>
              {l.name}
            </Chip>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">No service locations yet. Add them in Settings → Master data.</p>
      )}
    </Field>
  );
}

/** The role part of a user request: only technicians cover areas, only office staff have extra roles, and the main role is never repeated. */
export function roleBody(role: Role, extraRoles: Role[], locationIds: number[]) {
  return {
    role,
    service_location_ids: role === 'technician' ? locationIds : [],
    extra_roles: role === 'technician' ? [] : extraRoles.filter((r) => r !== role),
  };
}

/** Resend the invitation, or switch someone's login off and on. Shown only to those who manage users, never for yourself. */
export function LoginActions({ user, exited = false }: { user: Login; exited?: boolean }) {
  const { can, user: me } = useAuth();
  const [asking, setAsking] = useState(false);
  const active = user.status === 'active';
  const toggle = useApiMutation(() => api.patch(`/users/${user.id}/status`, { status: active ? 'inactive' : 'active' }), {
    invalidate: [['users'], ['staff-options'], ['hr-employees'], ['hr', 'employee', String(user.id)]],
    onSuccess: () => setAsking(false),
  });
  const resend = useApiMutation(() => api.post(`/users/${user.id}/invite`));
  if (!can('users.manage')) return null;
  if (user.status === 'invited') {
    return (
      <Button size="sm" variant="ghost" icon={<MailPlus className="h-3.5 w-3.5" />} loading={resend.isPending} onClick={() => resend.mutate(undefined)}>
        Resend invite
      </Button>
    );
  }
  // Someone who has left comes back with Rejoin, which also sets their stage and joining date.
  if (user.id === me?.id || (exited && !active)) return null;
  return (
    <>
      <Button size="sm" variant="ghost" className={active ? 'text-red-600 hover:bg-red-50' : 'text-emerald-700'} onClick={() => setAsking(true)}>
        {active ? 'Deactivate' : 'Activate'}
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        tone={active ? 'danger' : 'primary'}
        title={active ? `Deactivate ${user.name}?` : `Activate ${user.name}?`}
        message={active ? 'They will be signed out everywhere and cannot sign in. Their job history is kept.' : 'They will be able to sign in again.'}
        confirmLabel={active ? 'Deactivate' : 'Activate'}
        loading={toggle.isPending}
        onConfirm={() => toggle.mutate(undefined)}
      />
    </>
  );
}

const CONTACT = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50';

export function ContactLinks({ phone, email }: { phone: string | null; email: string | null }) {
  return (
    <>
      {phone && (
        <a href={`tel:${phone}`} className={CONTACT}>
          <Phone className="h-4 w-4" /> Call
        </a>
      )}
      {phone && (
        <a href={`https://wa.me/${phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}`} target="_blank" rel="noopener noreferrer" className={CONTACT}>
          <MessageCircle className="h-4 w-4" /> WhatsApp
        </a>
      )}
      {email && !email.endsWith('.local') && (
        <a href={`mailto:${email}`} className={CONTACT}>
          <Mail className="h-4 w-4" /> Email
        </a>
      )}
    </>
  );
}
