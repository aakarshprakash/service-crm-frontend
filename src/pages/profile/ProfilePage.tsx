import { useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, LogOut, Mail, Monitor, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { relative } from '@/lib/format';
import type { AuthUser } from '@/lib/types';
import { BrowserNotificationsCard } from '@/components/BrowserNotifications';
import { Badge, Button, Card, Field, Input, Modal, PageHeader } from '@/components/ui';

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const [profile, setProfile] = useState({ name: user?.name ?? '', phone: user?.phone ?? '' });
  const [pw, setPw] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [twoFactor, setTwoFactor] = useState<Setup | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [disabling, setDisabling] = useState(false);

  const saveProfile = useApiMutation(() => api.put<Envelope<{ user: AuthUser }>>('/auth/profile', profile), { toastValidation: false, onSuccess: (r) => setUser(r.data.user) });
  const changePw = useApiMutation(() => api.put('/auth/password', pw), { toastValidation: false, onSuccess: () => setPw({ current_password: '', password: '', password_confirmation: '' }) });
  const setup = useApiMutation((method: 'app' | 'email') => api.post<Envelope<{ method: 'app'; secret: string; otpauth_url: string } | { method: 'email'; sent_to: string }>>('/auth/two-factor', { method }), {
    success: '',
    onSuccess: async (r) => {
      setTwoFactor(r.data.method === 'email' ? r.data : { method: 'app', secret: r.data.secret, qr: await QRCode.toDataURL(r.data.otpauth_url, { margin: 1, width: 200 }) });
      setChoosing(false);
    },
  });

  if (!user) return null;
  const canUse2fa = user.role !== 'customer' && (user.two_factor_allowed !== false || user.two_factor_enabled);
  const off = user.two_factor_allowed === false;

  return (
    <>
      <PageHeader title="My profile" description={`${user.role_label}${user.tenant ? ` · ${user.tenant.name}` : ''}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Personal details" actions={<Button loading={saveProfile.isPending} onClick={() => saveProfile.mutate(undefined)}>Save</Button>}>
          <div className="space-y-4">
            <Field label="Name" error={fieldError(saveProfile.error, 'name')}>
              <Input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
            </Field>
            <Field label="Mobile" error={fieldError(saveProfile.error, 'phone')}>
              <Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} inputMode="tel" />
            </Field>
            <Field label="Email">
              <Input value={user.email ?? ''} disabled />
            </Field>
          </div>
        </Card>

        <Card title="Change password" actions={<Button loading={changePw.isPending} onClick={() => changePw.mutate(undefined)}>Update</Button>}>
          <div className="space-y-4">
            <Field label="Current password" error={fieldError(changePw.error, 'current_password')}>
              <Input type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
            </Field>
            <Field label="New password" error={fieldError(changePw.error, 'password')} hint="8+ characters with upper & lower case and a number. Other devices are signed out.">
              <Input type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} />
            </Field>
            <Field label="Confirm new password">
              <Input type="password" autoComplete="new-password" value={pw.password_confirmation} onChange={(e) => setPw({ ...pw, password_confirmation: e.target.value })} />
            </Field>
          </div>
        </Card>

        {canUse2fa && (
          <Card title="Two-step sign-in">
            <div className="flex items-start justify-between gap-4">
              <p className="text-sm text-slate-600">
                {off
                  ? 'You have set this up, but your company has it switched off, so you are not asked for a code.'
                  : user.two_factor_enabled
                    ? user.two_factor_method === 'email'
                      ? `After your password, we email a 6-digit code to ${user.email}.`
                      : 'After your password, you enter the 6-digit code from your authenticator app.'
                    : 'After your password, you also enter a 6-digit code, so a stolen password is not enough to get in. Get the code by email or from an authenticator app.'}
              </p>
              <Badge tone={user.two_factor_enabled && !off ? 'green' : 'slate'}>{user.two_factor_enabled && !off ? 'On' : 'Off'}</Badge>
            </div>
            <div className="mt-4">
              {user.two_factor_enabled ? (
                <Button variant="secondary" icon={<ShieldOff className="h-4 w-4" />} onClick={() => setDisabling(true)}>
                  Turn off
                </Button>
              ) : (
                <Button icon={<ShieldCheck className="h-4 w-4" />} onClick={() => setChoosing(true)}>
                  Turn on
                </Button>
              )}
            </div>
          </Card>
        )}

        <BrowserNotificationsCard />

        <MyDevices />

        <Card title="Session">
          <p className="text-sm text-slate-600">Signed in as {user.email ?? user.phone}.</p>
          <Button className="mt-4" variant="secondary" onClick={logout}>
            Sign out
          </Button>
        </Card>
      </div>

      {choosing && (
        <Modal open onClose={() => setChoosing(false)} title="How do you want to get your code?" footer={<Button variant="secondary" onClick={() => setChoosing(false)}>Cancel</Button>}>
          <div className="space-y-3">
            <MethodCard icon={<Mail className="h-5 w-5" />} title="By email" text={`A new code is sent to ${user.email ?? 'your email'} each time you sign in.`} busy={setup.isPending && setup.variables === 'email'} disabled={setup.isPending} onClick={() => setup.mutate('email')} />
            <MethodCard icon={<KeyRound className="h-5 w-5" />} title="Authenticator app" text="Google Authenticator, Microsoft Authenticator, 1Password and others. Works without internet on your phone." busy={setup.isPending && setup.variables === 'app'} disabled={setup.isPending} onClick={() => setup.mutate('app')} />
          </div>
        </Modal>
      )}
      {twoFactor && <ConfirmTwoFactor data={twoFactor} onDone={(u) => { setUser(u); setTwoFactor(null); }} onResend={() => setup.mutate('email')} onClose={() => setTwoFactor(null)} />}
      {disabling && <DisableTwoFactor onDone={(u) => { setUser(u); setDisabling(false); }} onClose={() => setDisabling(false)} />}
    </>
  );
}

type Setup = { method: 'app'; secret: string; qr: string } | { method: 'email'; sent_to: string };

function MethodCard({ icon, title, text, busy, disabled, onClick }: { icon: ReactNode; title: string; text: string; busy: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="flex w-full items-start gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-brand-400 hover:bg-brand-50/40 disabled:opacity-60">
      <span className="mt-0.5 text-brand-600">{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-slate-900">{busy ? 'One moment…' : title}</span>
        <span className="mt-0.5 block text-sm text-slate-500">{text}</span>
      </span>
    </button>
  );
}

function ConfirmTwoFactor({ data, onDone, onResend, onClose }: { data: Setup; onDone: (u: AuthUser) => void; onResend: () => void; onClose: () => void }) {
  const [code, setCode] = useState('');
  const m = useApiMutation(() => api.post<Envelope<{ user: AuthUser }>>('/auth/two-factor/confirm', { code, method: data.method }), { toastValidation: false, onSuccess: (r) => onDone(r.data.user) });
  return (
    <Modal open onClose={onClose} title="Turn on two-step sign-in" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={m.isPending} disabled={code.length !== 6} onClick={() => m.mutate(undefined)}>Verify & turn on</Button></>}>
      <div className="space-y-4 text-sm">
        {data.method === 'app' ? (
          <>
            <p>1. Scan this QR code with your authenticator app.</p>
            <img src={data.qr} alt="QR code for your authenticator app" className="mx-auto h-48 w-48 rounded-lg border border-slate-200" />
            <p className="text-center text-xs text-slate-500">
              Can't scan? Enter this key: <span className="select-all font-mono">{data.secret}</span>
            </p>
          </>
        ) : (
          <p>
            We sent a code to <b>{data.sent_to}</b>.
          </p>
        )}
        <Field label={data.method === 'app' ? '2. Enter the 6-digit code shown in the app' : 'Enter the 6-digit code'} error={fieldError(m.error, 'code')}>
          <Input inputMode="numeric" maxLength={6} className="text-center tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
        </Field>
        {data.method === 'email' && (
          <p className="text-slate-500">
            Not there? Check spam, or <button type="button" className="font-medium text-brand-600 hover:underline" onClick={onResend}>send it again</button>.
          </p>
        )}
      </div>
    </Modal>
  );
}

function DisableTwoFactor({ onDone, onClose }: { onDone: (u: AuthUser) => void; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const m = useApiMutation(() => api.delete<Envelope<{ user: AuthUser }>>('/auth/two-factor', { password }), { toastValidation: false, onSuccess: (r) => onDone(r.data.user) });
  return (
    <Modal open onClose={onClose} title="Turn off two-step sign-in?" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={m.isPending} onClick={() => m.mutate(undefined)}>Turn off</Button></>}>
      <Field label="Confirm with your password" error={fieldError(m.error, 'password')}>
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

interface MySession { id: number; app: 'web' | 'technician' | 'manager'; device: string; ip_address: string | null; last_used_at: string | null; signed_in_at: string; current: boolean }

const APP_NAME = { web: 'Web app', technician: 'Technician app', manager: 'Manager app' } as const;

/** Where I'm signed in, with sign-out for a lost phone or a shared computer. */
function MyDevices() {
  const q = useQuery({ queryKey: ['my-sessions'], queryFn: () => api.get<Envelope<MySession[]>>('/auth/sessions').then((r) => r.data) });
  const others = useApiMutation(() => api.post('/auth/sessions/sign-out-others'), { invalidate: [['my-sessions']] });
  const revoke = useApiMutation((id: number) => api.delete(`/auth/sessions/${id}`), { invalidate: [['my-sessions']] });
  const list = q.data ?? [];
  return (
    <Card
      title="Your devices"
      actions={
        list.length > 1 && (
          <Button size="sm" variant="secondary" icon={<LogOut className="h-4 w-4" />} loading={others.isPending} onClick={() => others.mutate(undefined)}>
            Sign out other devices
          </Button>
        )
      }
    >
      <ul className="divide-y divide-slate-100">
        {list.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <div className="flex items-center gap-3">
              {s.app === 'web' ? <Monitor className="h-4 w-4 text-slate-400" /> : <Smartphone className="h-4 w-4 text-slate-400" />}
              <div>
                <p className="font-medium text-slate-900">
                  {s.device} {s.current && <Badge tone="green">This device</Badge>}
                </p>
                <p className="text-xs text-slate-500">
                  {APP_NAME[s.app]} · {s.last_used_at ? `active ${relative(s.last_used_at)}` : `signed in ${relative(s.signed_in_at)}`}
                  {s.ip_address ? ` · IP ${s.ip_address}` : ''}
                </p>
              </div>
            </div>
            {!s.current && (
              <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={revoke.isPending && revoke.variables === s.id} onClick={() => revoke.mutate(s.id)}>
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!q.isLoading && !list.length && <p className="text-sm text-slate-500">No active sessions.</p>}
    </Card>
  );
}
