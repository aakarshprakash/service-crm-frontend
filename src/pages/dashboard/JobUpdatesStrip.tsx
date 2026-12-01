import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, PackageSearch, Radio, Wrench } from 'lucide-react';
import { api } from '@/lib/api';
import { relative } from '@/lib/format';
import { useMyNotifications } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import type { NotificationItem } from '@/lib/types';
import { toast } from '@/components/ui';

const LOOK: Record<string, { icon: typeof Wrench; tone: string }> = {
  in_progress: { icon: Wrench, tone: 'text-blue-600 bg-blue-50' },
  pending: { icon: CalendarClock, tone: 'text-amber-700 bg-amber-50' },
  part_pending: { icon: PackageSearch, tone: 'text-orange-700 bg-orange-50' },
  completed: { icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50' },
};
const MAX = 6;

/** The latest job updates from technicians (started, pending, waiting for a part, completed), newest first. */
export function JobUpdatesStrip() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data } = useMyNotifications();
  const updates = (data?.data ?? []).filter((n) => n.type === 'job_status').slice(0, MAX);
  if (!updates.length) return null;
  const unreadIds = updates.filter((n) => !n.read_at).map((n) => n.id);

  const send = (path: 'read' | 'clear', ids: number[]) =>
    api
      .post(`/notifications/${path}`, { ids })
      .then(() => qc.invalidateQueries({ queryKey: ['my-notifications'] }))
      .catch(() => toast.error('Couldn’t update the notifications. Try again.'));
  const markRead = (ids: number[]) => send('read', ids);

  const open = (n: NotificationItem) => {
    if (!n.read_at) markRead([n.id]);
    navigate(`/jobs/${n.data?.job_id}`);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-card" aria-label="Live job updates">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Radio className="h-4 w-4 text-brand-600" /> Live job updates
          {unreadIds.length > 0 && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">{unreadIds.length} new</span>}
        </h2>
        <button type="button" className="text-xs font-medium text-slate-500 hover:text-red-600 hover:underline" onClick={() => send('clear', updates.map((n) => n.id))}>
          Clear
        </button>
      </header>
      <ul className="scroll-light flex gap-3 overflow-x-auto p-3">
        {updates.map((n) => {
          const look = LOOK[String(n.data?.status)] ?? LOOK.in_progress;
          const Icon = look.icon;
          return (
            <li key={n.id} className="shrink-0">
              <button
                type="button"
                onClick={() => open(n)}
                className={cn(
                  'flex w-64 items-start gap-3 rounded-lg border px-3 py-2.5 text-left hover:bg-slate-50',
                  n.read_at ? 'border-slate-200' : 'border-brand-200 bg-brand-50/50',
                )}
              >
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', look.tone)}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-900">{n.title}</span>
                  <span className="block truncate text-xs text-slate-600">{n.message}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-400">{relative(n.created_at)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
