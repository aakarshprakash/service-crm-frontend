import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { BellRing } from 'lucide-react';
import { homePath, useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { useApiMutation } from '@/lib/hooks';
import { notificationPath } from '@/lib/notificationLink';
import { askSnoozed, fetchWebPushKey, keepWebPush, snoozeAsk, turnOffWebPush, turnOnWebPush, webPushState, type WebPushState } from '@/lib/webPush';
import { Badge, Button, Card, toast } from '@/components/ui';

const CHANGED = 'servon-web-push-changed';

/** Pop-up notifications in this browser: their state, and turning them on or off. */
export function useWebPush() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const userId = user?.id ?? 0;
  // Servon support signed in as someone must not receive that person's notifications.
  const allowed = !!user && !user.impersonating && user.role !== 'super_admin' && user.role !== 'customer';
  const { data: key } = useQuery({ queryKey: ['web-push-key'], queryFn: fetchWebPushKey, enabled: allowed, staleTime: Infinity });
  const [state, setState] = useState<WebPushState>(() => webPushState(userId));
  const [busy, setBusy] = useState(false);

  // The prompt, the bell and the profile page show the same state.
  useEffect(() => {
    const update = () => setState(webPushState(userId));
    update();
    window.addEventListener(CHANGED, update);
    window.addEventListener('focus', update); // back from the browser's own settings
    return () => {
      window.removeEventListener(CHANGED, update);
      window.removeEventListener('focus', update);
    };
  }, [userId]);

  const run = async (change: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await change();
    } catch (e) {
      // "push service error": the browser could not reach its own push service.
      toast.error(e instanceof DOMException ? t('popups.failed') : (e as Error).message);
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(CHANGED));
    }
  };

  return {
    state: allowed && key ? state : ('unsupported' as const),
    publicKey: allowed ? (key ?? null) : null,
    busy,
    turnOn: () =>
      run(async () => {
        const now = await turnOnWebPush(userId, key!);
        if (now === 'on') toast.success(t('popups.nowOn'));
        else if (now === 'blocked') toast.error(t('popups.blocked'));
      }),
    turnOff: () => run(turnOffWebPush),
  };
}

/** Renews this browser's registration once per app start. */
export function useKeepWebPush() {
  const { user } = useAuth();
  const { publicKey } = useWebPush();
  const userId = user?.id;
  useEffect(() => {
    if (userId && publicKey) keepWebPush(userId, publicKey).catch(() => undefined); // tried again at the next start
  }, [userId, publicKey]);
}

/** Our own question first: the browser's Allow / Block can only be asked once, and "Block" is hard to undo. */
export function WebPushPrompt() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { state, busy, turnOn } = useWebPush();
  const [hidden, setHidden] = useState(askSnoozed);
  // Technicians get these on their phone app; they can still turn them on in their profile.
  if (hidden || state !== 'off' || user?.role === 'technician') return null;
  const close = () => {
    snoozeAsk();
    setHidden(true);
  };
  return (
    <div role="dialog" aria-labelledby="popups-ask" className="fixed inset-x-4 bottom-4 z-30 rounded-xl border border-slate-200 bg-white p-4 shadow-lift animate-fade-in sm:left-auto sm:w-96 print:hidden">
      <div className="flex gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <BellRing className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <p id="popups-ask" className="text-sm font-semibold text-slate-900">{t('popups.askTitle')}</p>
          <p className="mt-0.5 text-sm text-slate-600">{t('popups.askText')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" loading={busy} onClick={turnOn}>{t('popups.turnOn')}</Button>
            <Button size="sm" variant="ghost" onClick={close}>{t('popups.notNow')}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Profile page: on / off for this browser, and a test. */
export function BrowserNotificationsCard() {
  const { t } = useTranslation();
  const { state, busy, turnOn, turnOff } = useWebPush();
  const test = useApiMutation(() => api.post('/auth/web-push/test'));
  if (state === 'unsupported') return null;
  return (
    <Card title={t('popups.title')}>
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm text-slate-600">{state === 'blocked' ? t('popups.blocked') : t('popups.about')}</p>
        <Badge tone={state === 'on' ? 'green' : 'slate'}>{state === 'on' ? t('popups.on') : t('popups.off')}</Badge>
      </div>
      {state !== 'blocked' && (
        <div className="mt-4 flex flex-wrap gap-2">
          {state === 'on' ? (
            <>
              <Button loading={test.isPending} onClick={() => test.mutate(undefined)}>{t('popups.test')}</Button>
              <Button variant="secondary" loading={busy} onClick={turnOff}>{t('popups.turnOff')}</Button>
            </>
          ) : (
            <Button icon={<BellRing className="h-4 w-4" />} loading={busy} onClick={turnOn}>{t('popups.turnOn')}</Button>
          )}
        </div>
      )}
    </Card>
  );
}

/** /notification: where a clicked pop-up lands when no Servon tab was open. */
export function OpenNotification() {
  const { user, can } = useAuth();
  const [params] = useSearchParams();
  let data: Record<string, unknown> = {};
  try {
    data = (JSON.parse(params.get('data') || '{}') as Record<string, unknown> | null) ?? {};
  } catch {
    /* a cut-off address: just open the home page */
  }
  const id = Number(data.notification_id) || null;
  useEffect(() => {
    if (id) api.post('/notifications/read', { ids: [id] }).catch(() => undefined);
  }, [id]);
  return <Navigate to={notificationPath({ type: params.get('type') ?? '', data }, { role: user?.role, can }) ?? homePath(user)} replace />;
}
