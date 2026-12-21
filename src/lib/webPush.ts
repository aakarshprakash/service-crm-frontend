import { api, type Envelope } from './api';

/**
 * Pop-up notifications in this browser (standard Web Push; public/sw.js shows them).
 * They belong to one person's sign-in: the server stops them when that sign-in ends.
 */

/** off: can be turned on. blocked: the person said no in the browser itself, only its settings can undo that. */
export type WebPushState = 'unsupported' | 'blocked' | 'off' | 'on';

const ON_KEY = 'servon.webPush.user';
const SNOOZE_KEY = 'servon.webPush.askAgainAt';
const SNOOZE_DAYS = 14;

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage blocked: asked again next time */
  }
};

export function webPushState(userId: number): WebPushState {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && read(ON_KEY) === String(userId) ? 'on' : 'off';
}

export const askSnoozed = () => Number(read(SNOOZE_KEY) ?? 0) > Date.now();
export const snoozeAsk = () => write(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));

/** The server's public key as the bytes the browser wants. */
export function keyBytes(base64url: string): Uint8Array {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, ''));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((v, i) => v === b[i]);

async function subscribe(publicKey: string): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  const key = keyBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  // Made with another key (the server's keys were replaced): it would never receive anything.
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  await api.post('/auth/web-push', { endpoint, keys });
}

/** Call from a click: browsers only show their Allow / Block question then. */
export async function turnOnWebPush(userId: number, publicKey: string): Promise<WebPushState> {
  if (!supported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  await subscribe(publicKey);
  write(ON_KEY, String(userId));
  return 'on';
}

/** On every app start: a new sign-in or a renewed browser address has to reach the server. */
export async function keepWebPush(userId: number, publicKey: string): Promise<void> {
  if (webPushState(userId) === 'on') await subscribe(publicKey);
}

export async function turnOffWebPush(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration('/sw.js');
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api.delete('/auth/web-push', { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  write(ON_KEY, null);
}

/** Null while the server has no browser notifications (an older backend, or keys it could not make). */
export const fetchWebPushKey = () =>
  api
    .get<Envelope<{ public_key: string | null }>>('/auth/web-push')
    .then((r) => r.data.public_key)
    .catch(() => null);
