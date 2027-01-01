import { useEffect } from 'react';

// Last activity is kept in localStorage so every open tab shares one clock.
const LAST_KEY = 'servicecrm.lastActivity';
const NOTE_KEY = 'servicecrm.idleSignedOut';
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
const CHECK_EVERY_MS = 15_000;
const WRITE_EVERY_MS = 5_000; // pointermove fires constantly; record it at most this often

/** True when the last recorded activity (in any tab) is older than the limit. */
export function isIdle(lastActivity: number | null, minutes: number, now: number): boolean {
  return minutes > 0 && lastActivity !== null && now - lastActivity > minutes * 60_000;
}

/** Signs the person out of the web app after `minutes` with no mouse, keyboard or touch use; 0 = never. */
export function useIdleSignOut(minutes: number, signOut: () => void | Promise<void>) {
  useEffect(() => {
    if (minutes <= 0) return;
    const read = () => Number(localStorage.getItem(LAST_KEY)) || null;
    const expire = () => {
      if (!isIdle(read(), minutes, Date.now())) return false;
      sessionStorage.setItem(NOTE_KEY, String(minutes));
      localStorage.removeItem(LAST_KEY);
      void signOut();
      return true;
    };
    // Coming back after the browser was closed past the limit also signs out.
    if (expire()) return;

    let lastWrite = 0;
    const touch = () => {
      const now = Date.now();
      if (now - lastWrite < WRITE_EVERY_MS) return;
      lastWrite = now;
      localStorage.setItem(LAST_KEY, String(now));
    };
    touch();
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(expire, CHECK_EVERY_MS);
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
    };
  }, [minutes, signOut]);
}

/** For the login page: the minutes the person was idle before being signed out, if that happened.
 *  Cleared on the next sign-in (setToken), not here: the login page can mount twice on the way out. */
export function idleNote(): string | null {
  return sessionStorage.getItem(NOTE_KEY);
}
