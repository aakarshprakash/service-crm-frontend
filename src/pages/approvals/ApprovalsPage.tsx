import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, CircleCheckBig } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useApiMutation } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Job } from '@/lib/types';
import { Button, PageHeader, QueryState } from '@/components/ui';
import { CancelDialog, RejectCancelDialog, RejectResumeDialog } from '@/pages/jobs/jobDialogs';
import { APPROVALS_KEY, APPROVAL_KINDS, dropApproval, useApprovals, type ApprovalItem, type ApprovalKind } from './useApprovals';

type Filter = 'all' | ApprovalKind;
type Entry = ApprovalItem & { kind: ApprovalKind };
type Decision = { kind: 'approve-cancel' | 'reject-cancel' | 'reject-resume'; entry: Entry };

const TAB_LABEL: Record<Filter, string> = { all: 'All', cancel: 'Cancellations', resume: 'Asked to resume', blocked: 'Not asked yet' };

/** How each kind is named in its row: what happened, in a sentence. */
const KIND_TAG: Record<ApprovalKind, { label: string; tone: string }> = {
  cancel: { label: 'Cancellation', tone: 'bg-red-50 text-red-700 ring-red-600/15' },
  resume: { label: 'Resume request', tone: 'bg-brand-50 text-brand-700 ring-brand-600/15' },
  blocked: { label: 'Waiting for approval', tone: 'bg-amber-50 text-amber-800 ring-amber-600/20' },
};

/**
 * The office's queue of job decisions, oldest first: a technician asked to cancel, asked to go back to a job left
 * pending, or left it pending and can't start the next visit until someone approves. Each is decided in its row.
 */
export default function ApprovalsPage() {
  const { t } = useTranslation();
  const q = useApprovals();
  const [filter, setFilter] = useState<Filter>('all');
  const [decision, setDecision] = useState<Decision | null>(null);

  const entries: Entry[] = APPROVAL_KINDS.flatMap((k) => (q.data?.kinds[k]?.items ?? []).map((i) => ({ ...i, kind: k })))
    .sort((a, b) => (a.since ?? '9').localeCompare(b.since ?? '9'));
  const counts = Object.fromEntries(APPROVAL_KINDS.map((k) => [k, q.data?.kinds[k]?.count ?? 0])) as Record<ApprovalKind, number>;
  const total = q.data?.total ?? 0;
  const shown = filter === 'all' ? entries : entries.filter((e) => e.kind === filter);
  const tabs: Filter[] = ['all', ...APPROVAL_KINDS.filter((k) => q.data?.kinds[k])];

  return (
    <>
      <PageHeader
        title={t('approvals.title', 'Approvals')}
        description={
          total
            ? t('approvals.summary', '{{count}} job(s) are waiting for your decision. The longest has waited {{wait}}.', { count: total, wait: waitText(q.data?.oldest ?? null).long })
            : t('approvals.summaryClear', 'Requests from technicians to cancel a job or go back to one left pending show up here.')
        }
      />
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        {!total ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <CircleCheckBig className="h-10 w-10 text-emerald-500" strokeWidth={1.6} />
            <p className="mt-4 text-base font-semibold text-slate-900">{t('approvals.clear', 'Nothing is waiting for you')}</p>
            <p className="mt-1 max-w-sm text-sm text-slate-500">{t('approvals.clearHint', 'Every cancellation and resume request has been decided.')}</p>
            <Link to="/jobs" className="mt-5 text-sm font-medium text-brand-700 hover:underline">
              {t('approvals.toJobs', 'Go to jobs')}
            </Link>
          </div>
        ) : (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
            <div role="tablist" aria-label={t('approvals.filter', 'Show')} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 px-3 pt-2">
              {tabs.map((f) => {
                const n = f === 'all' ? total : counts[f];
                const on = filter === f;
                return (
                  <button
                    key={f}
                    role="tab"
                    aria-selected={on}
                    onClick={() => setFilter(f)}
                    className={cn(
                      '-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                      on ? 'border-brand-600 text-navy-900' : 'border-transparent text-slate-500 hover:text-slate-800',
                    )}
                  >
                    {t(`approvals.tab.${f}`, TAB_LABEL[f])}
                    <span className={cn('rounded-full px-1.5 text-xs tabular-nums', on ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}>{n}</span>
                  </button>
                );
              })}
            </div>
            {shown.length ? (
              <ul className="divide-y divide-slate-100">
                {shown.map((e) => (
                  <Row key={`${e.kind}-${e.id}`} entry={e} onDecide={(kind) => setDecision({ kind, entry: e })} />
                ))}
              </ul>
            ) : (
              <p className="px-6 py-10 text-center text-sm text-slate-500">{t('approvals.noneOfKind', 'None of these are waiting.')}</p>
            )}
          </section>
        )}
      </QueryState>

      {decision?.kind === 'approve-cancel' && <CancelDialog job={asJob(decision.entry)} approving onClose={() => setDecision(null)} />}
      {decision?.kind === 'reject-cancel' && <RejectCancelDialog job={asJob(decision.entry)} onClose={() => setDecision(null)} />}
      {decision?.kind === 'reject-resume' && <RejectResumeDialog job={asJob(decision.entry)} onClose={() => setDecision(null)} />}
    </>
  );
}

function Row({ entry, onDecide }: { entry: Entry; onDecide: (kind: Decision['kind']) => void }) {
  const { t } = useTranslation();
  const { can } = useAuth();
  const qc = useQueryClient();
  const wait = waitText(entry.since);
  const approve = useApiMutation(() => api.post(`/jobs/${entry.id}/resume/approve`), {
    invalidate: [APPROVALS_KEY, ['jobs'], ['job', String(entry.id)]],
    onSuccess: () => dropApproval(qc, entry.id),
  });
  const who = entry.person ?? t('approvals.theTechnician', 'The technician');

  const what = {
    cancel: t('approvals.what.cancel', '{{who}} asked to cancel this job', { who }),
    resume: t('approvals.what.resume', '{{who}} asked to go back to this job', { who }),
    blocked: t('approvals.what.blocked', '{{who}} left this job pending and can’t start the next visit until you approve', { who }),
  }[entry.kind];

  return (
    <li className="grid grid-cols-[4.5rem_1fr] gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-[5.5rem_1fr_auto] sm:items-center sm:px-6">
      {/* The wait is what sets the order and the urgency: read first, coloured by how long. */}
      <div className={cn('row-span-2 self-start border-l-[3px] pl-3 sm:row-span-1 sm:self-center', wait.tone.rule)} title={entry.since ? t('approvals.since', 'Waiting since {{when}}', { when: dateTime(entry.since) }) : undefined}>
        <p className={cn('text-2xl font-bold leading-none tabular-nums', wait.tone.text)}>{wait.value}</p>
        <p className="mt-1 text-xs text-slate-500">{wait.unit}</p>
      </div>

      <div className="min-w-0">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <Link to={`/jobs/${entry.id}`} className="rounded font-semibold text-navy-900 hover:text-brand-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
            {entry.ref}
          </Link>
          {entry.title && <span className="text-sm text-slate-700">{entry.title}{entry.city ? `, ${entry.city}` : ''}</span>}
          <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', KIND_TAG[entry.kind].tone)}>{t(`approvals.tag.${entry.kind}`, KIND_TAG[entry.kind].label)}</span>
        </p>
        <p className="mt-1 text-sm text-slate-600">{what}</p>
        {entry.note && <p className="mt-1.5 max-w-prose border-l-2 border-slate-200 pl-3 text-sm italic text-slate-700">{entry.note}</p>}
      </div>

      <div className="col-start-2 flex flex-wrap gap-2 sm:col-start-3 sm:justify-end">
        {entry.kind === 'cancel' && can('jobs.approve_cancel') && (
          <>
            <Button size="sm" variant="secondary" onClick={() => onDecide('reject-cancel')}>
              {t('approvals.sendBack', 'Keep the job')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onDecide('approve-cancel')}>
              {t('approvals.approveCancel', 'Cancel the job')}
            </Button>
          </>
        )}
        {entry.kind !== 'cancel' && can('jobs.approve_resume') && (
          <>
            {entry.kind === 'resume' && (
              <Button size="sm" variant="secondary" onClick={() => onDecide('reject-resume')}>
                {t('approvals.notYet', 'Not yet')}
              </Button>
            )}
            <Button size="sm" icon={<Check className="h-4 w-4" />} loading={approve.isPending} onClick={() => approve.mutate(undefined)}>
              {t('approvals.approveResume', 'Approve next visit')}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

/** The dialogs need only the job's id (and, to approve a cancellation, the technician's reason). */
function asJob(e: Entry): Job {
  return { id: e.id, crm_call_id: e.ref, cancel_reason: e.note } as unknown as Job;
}

/** "46 days", "5 hours": the number and unit apart, and a colour for how urgent it is. */
function waitText(since: string | null) {
  const hours = since ? (Date.now() - new Date(since).getTime()) / 3_600_000 : 0;
  const days = Math.floor(hours / 24);
  const [value, unit] = hours < 1 ? ['<1', 'hour'] : hours < 24 ? [String(Math.floor(hours)), Math.floor(hours) === 1 ? 'hour' : 'hours'] : [String(days), days === 1 ? 'day' : 'days'];
  const tone = hours < 24
    ? { text: 'text-slate-700', rule: 'border-slate-300' }
    : days < 3
      ? { text: 'text-amber-700', rule: 'border-amber-400' }
      : { text: 'text-red-700', rule: 'border-red-500' };
  return { value, unit, long: `${value} ${unit}`, tone };
}
