import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { Button, Field, Input } from '@/components/ui';
import { homePath, useAuth } from '@/auth/AuthProvider';
import { idleNote as readIdleNote } from '@/auth/useIdleSignOut';
import { api, ApiError, setToken, type Envelope } from '@/lib/api';
import { safeNext } from '@/lib/utils';
import type { AuthUser } from '@/lib/types';

export default function Login() {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  /** Where the code comes from, once the password was right. */
  const [step, setStep] = useState<{ method: 'app' | 'email'; sent_to?: string | null } | null>(null);
  const needsCode = !!step;
  const [wait, setWait] = useState(0);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const [idleNote] = useState(readIdleNote);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const signIn = async (withCode?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<Envelope<{ user?: AuthUser; two_factor?: boolean; method?: 'app' | 'email'; sent_to?: string | null; token?: string }>>('/auth/login', { email, password, code: withCode });
      if (res.data.two_factor) {
        setStep({ method: res.data.method ?? 'app', sent_to: res.data.sent_to });
        setCode('');
        if (res.data.method === 'email') setWait(30);
        return;
      }
      const user = res.data.user!;
      setToken(res.data.token ?? null);
      setUser(user);
      navigate(safeNext(params.get('next'), homePath(user)), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, t('auth.login.failed')));
    } finally {
      setLoading(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    signIn(needsCode ? code : undefined);
  };

  return (
    <AuthLayout
      title={needsCode ? t('auth.login.twoFactorTitle') : t('auth.login.title')}
      subtitle={step?.method === 'email' ? t('auth.login.emailCodeSubtitle', { email: step.sent_to }) : needsCode ? t('auth.login.twoFactorSubtitle') : t('auth.login.subtitle')}
    >
      <form onSubmit={submit} className="space-y-5" noValidate>
        {idleNote && !error && (
          <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800" role="status">
            You were signed out after {idleNote} minutes with no activity. Sign in again to continue.
          </div>
        )}
        {error && !error.field('email') && !error.field('code') && (
          <div className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700" role="alert">
            {error.message}
          </div>
        )}
        {!needsCode ? (
          <>
            <Field label={t('auth.email')} error={error?.field('email')} htmlFor="email">
              <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!error?.field('email')} autoFocus />
            </Field>
            <Field
              label={
                <span className="flex items-center justify-between">
                  {t('auth.password')}
                  <Link to="/forgot-password" className="text-xs font-medium text-brand-600 hover:underline">
                    {t('auth.login.forgot')}
                  </Link>
                </span>
              }
              error={error?.field('password')}
              htmlFor="password"
            >
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          </>
        ) : (
          <Field label={t('auth.login.code')} error={error?.field('code')} htmlFor="code">
            <div className="relative">
              <ShieldCheck className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="pl-9 tracking-[0.4em]"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                autoFocus
              />
            </div>
          </Field>
        )}
        <Button type="submit" className="w-full" size="lg" loading={loading} disabled={needsCode && code.length !== 6}>
          {needsCode ? t('auth.login.verify') : t('auth.login.submit')}
        </Button>
        {step?.method === 'email' && (
          <button type="button" disabled={wait > 0 || loading} className="w-full text-center text-sm font-medium text-brand-600 hover:underline disabled:text-slate-400 disabled:no-underline" onClick={() => signIn()}>
            {wait > 0 ? t('auth.login.resendIn', { seconds: wait }) : t('auth.login.resend')}
          </button>
        )}
        {needsCode && (
          <button type="button" className="w-full text-center text-sm text-slate-500 hover:text-slate-700" onClick={() => { setStep(null); setCode(''); setError(null); }}>
            {t('auth.login.otherAccount')}
          </button>
        )}
      </form>
    </AuthLayout>
  );
}
