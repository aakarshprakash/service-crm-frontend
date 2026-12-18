import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ExternalLink, MapPin, MessageSquareWarning, ShieldCheck, Star } from 'lucide-react';
import { Badge, Select } from '@/components/ui';
import { cn } from '@/lib/utils';
import { date as shortDate } from '@/lib/format';
import type { JobAgeSettings, JobStatus, Priority } from '@/lib/types';

const statusTone: Record<string, 'slate' | 'blue' | 'amber' | 'green' | 'red' | 'violet' | 'sky'> = {
  open: 'sky',
  in_progress: 'violet',
  pending: 'amber',
  part_pending: 'red',
  cancel_requested: 'red',
  completed: 'green',
  cancelled: 'slate',
  rescheduled: 'blue',
  unpaid: 'red',
  partial: 'amber',
  paid: 'green',
  submitted: 'amber',
  verified: 'blue',
  closed: 'green',
  active: 'green',
  inactive: 'slate',
  invited: 'amber',
  trial: 'violet',
  suspended: 'red',
  sent: 'green',
  failed: 'red',
  queued: 'amber',
  success: 'green',
};

/** A job waiting for a technician. Blinks while `blink` is on (Settings → Preferences) and the job is still open. */
export function UnassignedTag({ blink, className }: { blink?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-200', blink && 'motion-safe:animate-blink', className)}>
      <span aria-hidden className="h-2 w-2 rounded-full bg-red-600" />
      No technician
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <Badge tone={statusTone[status] ?? 'slate'} dot>
      {t(`status.${status}`, { defaultValue: status.replace(/_/g, ' ') })}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const { t } = useTranslation();
  const tone = priority === 'high' ? 'red' : priority === 'medium' ? 'amber' : 'slate';
  return <Badge tone={tone}>{t(`priority.${priority}`)}</Badge>;
}

export function MethodLabel({ method }: { method: string | null | undefined }) {
  const { t } = useTranslation();
  if (!method) return <>–</>;
  return <>{t(`method.${method}`, { defaultValue: method })}</>;
}

/**
 * Marks a unit that is under warranty, with the date its cover runs to when that is on record.
 * Shows nothing for a unit that is out of cover or has no warranty details.
 */
export function WarrantyBadge({ unit, className }: { unit: { under_warranty?: boolean; warranty_type: string | null; warranty_expiry: string | null } | null | undefined; className?: string }) {
  if (!unit?.under_warranty) return null;
  const kind = unit.warranty_type === 'amc' ? 'AMC' : unit.warranty_type === 'extended' ? 'Extended warranty' : 'Under warranty';
  return (
    <Badge tone="green" className={className}>
      <ShieldCheck className="h-3 w-3" />
      {kind}
      {unit.warranty_expiry && ` till ${shortDate(unit.warranty_expiry)}`}
    </Badge>
  );
}

type FeedbackFields = { status: string; feedback_taken_by?: number | null; review?: unknown };

/**
 * A completed job's feedback is collected once a staff member has marked it (feedback_taken_by) or the customer
 * rated it on the portal. Anything else is still pending: a code the technician typed on site isn't enough, and
 * neither are jobs completed before feedback was tracked (the server stamps those as taken so they stay out of the
 * technician app, but nothing was recorded). Matches the server's "Feedback pending" filter.
 */
export function isFeedbackCollected(job: FeedbackFields): boolean {
  return !!job.feedback_taken_by || !!job.review;
}

export function FeedbackBadge({ job }: { job: FeedbackFields }) {
  if (job.status !== 'completed') return null;
  if (isFeedbackCollected(job)) return <Badge tone="green"><CheckCircle2 className="h-3 w-3" />Feedback collected</Badge>;
  return <Badge tone="amber"><MessageSquareWarning className="h-3 w-3" />Feedback pending</Badge>;
}

export const JOB_STATUSES: JobStatus[] =['open', 'in_progress', 'pending', 'part_pending', 'cancel_requested', 'completed', 'cancelled'];

/** How old an unfinished job is getting, oldest first, from the days set in Settings. Closed jobs' clocks have stopped, so they're never highlighted. */
export function ageBands(days: JobAgeSettings = { warning: 3, old: 7, critical: 14 }) {
  const range = (from: number, next: number) => (next - 1 === from ? `${from} days` : `${from}–${next - 1} days`);
  return [
    { from: days.critical, label: `${days.critical}+ days`, row: 'bg-red-50/70 [&>td:first-child]:shadow-[inset_3px_0_0_0_#ef4444]', pill: 'bg-red-100 text-red-800', dot: 'bg-red-500', card: 'border-l-4 border-l-red-500' },
    { from: days.old, label: range(days.old, days.critical), row: 'bg-orange-50/70 [&>td:first-child]:shadow-[inset_3px_0_0_0_#f97316]', pill: 'bg-orange-100 text-orange-800', dot: 'bg-orange-500', card: 'border-l-4 border-l-orange-500' },
    { from: days.warning, label: range(days.warning, days.old), row: 'bg-amber-50/70 [&>td:first-child]:shadow-[inset_3px_0_0_0_#f59e0b]', pill: 'bg-amber-100 text-amber-900', dot: 'bg-amber-500', card: 'border-l-4 border-l-amber-500' },
  ];
}

export type AgeBand = ReturnType<typeof ageBands>[number];

export function ageBand(job: { status: string; call_age_days?: number | null }, bands: AgeBand[]) {
  if (job.status === 'completed' || job.status === 'cancelled') return undefined;
  return bands.find((b) => (job.call_age_days ?? 0) >= b.from);
}

/** Location preview without an API key (OpenStreetMap) + deep link to Google Maps. */
export function MapEmbed({ lat, lng, label, className }: { lat: number | null | undefined; lng: number | null | undefined; label?: string; className?: string }) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return (
      <div className={cn('flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500', className)}>
        <MapPin className="mr-2 h-4 w-4" /> No location captured yet
      </div>
    );
  }
  const d = 0.004;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`;
  return (
    <div className={cn('overflow-hidden rounded-lg border border-slate-200', className)}>
      <iframe title={label ?? 'Location map'} src={src} className="h-48 w-full" loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" />
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-between bg-slate-50 px-3 py-2 text-xs font-medium text-brand-700 hover:bg-slate-100"
      >
        <span>
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </span>
        <span className="inline-flex items-center gap-1">
          Open in Google Maps <ExternalLink className="h-3 w-3" />
        </span>
      </a>
    </div>
  );
}

export function Stars({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5', i <= Math.round(rating) ? 'fill-amber-400 text-amber-400' : 'text-slate-300')} />
      ))}
    </span>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
        {actions}
      </div>
      {children}
    </div>
  );
}

/** The GST filter on the invoice and estimate lists. The value is sent to the server as `gst`. */
export function GstFilter({ value, onChange, className = 'sm:w-44' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label="GST">
      <option value="">GST + non-GST</option>
      <option value="gst">GST (all)</option>
      <option value="exclusive">GST exclusive</option>
      <option value="inclusive">GST inclusive</option>
      <option value="non_gst">Non-GST</option>
    </Select>
  );
}
