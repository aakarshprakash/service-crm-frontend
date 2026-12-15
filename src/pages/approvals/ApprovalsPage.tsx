import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarOff, Check, ChevronRight, ClipboardCheck, Hourglass, PauseCircle, ReceiptText, RotateCcw, Wallet, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useApiMutation } from '@/lib/hooks';
import { dateTime, moneyWhole as money, relative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button, Card, EmptyState, PageHeader, QueryState } from '@/components/ui';
import { APPROVALS_KEY, APPROVAL_KINDS, isOld, useApprovals, type ApprovalItem, type ApprovalKind } from './useApprovals';

interface KindInfo {
  title: string;
  hint: string;
  icon: ReactNode;
  /** The page where it is decided. */
  link: (i: ApprovalItem) => string;
  /** Where the whole list lives, for "see all". */
  all?: string;
}

/**
 * Everything waiting for this person to decide, oldest first: technicians' requests to cancel or go back to a
 * job, pending jobs nobody can visit until approved, expense claims, cash handovers and leave.
 */
export default function ApprovalsPage() {
  const { t } = useTranslation();
  const q = useApprovals();
  const info = useKindInfo();
  const kinds = APPROVAL_KINDS.filter((k) => q.data?.kinds[k]);
  const waiting = kinds.filter((k) => (q.data?.kinds[k]?.count ?? 0) > 0);

  return (
    <>
      <PageHeader
        title={t('approvals.title', 'Approvals')}
        description={t('approvals.description', 'Everything waiting for your decision, oldest first. Items waiting more than a day are shown in red, and you get a reminder for them each morning.')}
      />
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        {!waiting.length ? (
          <Card>
            <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title={t('approvals.clear', 'Nothing waiting for you')} message={t('approvals.clearHint', 'Every request you decide has been dealt with.')} />
          </Card>
        ) : (
          <div className="space-y-5">
            <Summary kinds={waiting} />
            {waiting.map((k) => (
              <KindCard key={k} kind={k} info={info[k]} />
            ))}
          </div>
        )}
      </QueryState>
    </>
  );
}

function useKindInfo(): Record<ApprovalKind, KindInfo> {
  const { t } = useTranslation();
  const job = (i: ApprovalItem) => `/jobs/${i.id}`;
  return {
    cancel: { title: t('approvals.cancel', 'Cancellation requests'), hint: t('approvals.cancelHint', 'A technician asked to cancel the job. Approve or send it back.'), icon: <XCircle className="h-5 w-5" />, link: job, all: '/jobs?status=cancel_requested' },
    resume: { title: t('approvals.resume', 'Asked to resume'), hint: t('approvals.resumeHint', 'The technician left the job pending and asked to go back to it.'), icon: <RotateCcw className="h-5 w-5" />, link: job },
    blocked: {
      title: t('approvals.blocked', 'Pending jobs waiting for approval'),
      hint: t('approvals.blockedHint', 'Left pending after a visit. The technician can’t start the next visit until you approve, and hasn’t asked yet.'),
      icon: <PauseCircle className="h-5 w-5" />,
      link: job,
    },
    claims: { title: t('approvals.claims', 'Expense claims'), hint: t('approvals.claimsHint', 'Approving records the expense.'), icon: <ReceiptText className="h-5 w-5" />, link: (i) => `/accounts/expense-claims?status=all&claim=${i.id}`, all: '/accounts/expense-claims' },
    cash: { title: t('approvals.cash', 'Cash handovers to check'), hint: t('approvals.cashHint', 'Count the cash and take it in.'), icon: <Wallet className="h-5 w-5" />, link: (i) => `/accounts/cash-close/${i.id}`, all: '/accounts/cash-close?status=submitted' },
    leave: { title: t('approvals.leave', 'Leave requests'), hint: t('approvals.leaveHint', 'Approve or reject on the leave page.'), icon: <CalendarOff className="h-5 w-5" />, link: () => '/hr/leave', all: '/hr/leave' },
  };
}

/** One chip per kind with its count, jumping to its card. */
function Summary({ kinds }: { kinds: ApprovalKind[] }) {
  const q = useApprovals();
  const info = useKindInfo();
  return (
    <div className="flex flex-wrap gap-2">
      {kinds.map((k) => {
        const d = q.data?.kinds[k];
        const old = isOld(d?.oldest ?? null);
        return (
          <a
            key={k}
            href={`#${k}`}
            className={cn('inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-sm font-medium shadow-card hover:shadow-lift', old ? 'border-red-200 text-red-800' : 'border-slate-200 text-slate-700')}
          >
            <span className="font-bold tabular-nums">{d?.count}</span>
            {info[k].title}
          </a>
        );
      })}
    </div>
  );
}

function KindCard({ kind, info }: { kind: ApprovalKind; info: KindInfo }) {
  const { t } = useTranslation();
  const { can } = useAuth();
  const data = useApprovals().data?.kinds[kind];
  const canResume = (kind === 'resume' || kind === 'blocked') && can('jobs.approve_resume');
  if (!data) return null;

  return (
    <div id={kind} className="scroll-mt-20">
      <Card
        padded={false}
        title={
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">{info.icon}</span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                {info.title} <span className="ml-1 tabular-nums text-slate-400">{data.count}</span>
              </h2>
              <p className="text-xs text-slate-500">{info.hint}</p>
            </div>
          </div>
        }
        actions={
          info.all && (
            <Link to={info.all} className="whitespace-nowrap text-sm font-medium text-brand-700 hover:underline">
              {t('approvals.seeAll', 'See all')}
            </Link>
          )
        }
      >
        <ul className="divide-y divide-slate-100">
          {data.items.map((i) => (
            <Row key={i.id} item={i} to={info.link(i)} approve={canResume ? i.id : null} />
          ))}
        </ul>
        {data.count > data.items.length && (
          <p className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500">{t('approvals.more', 'Showing the oldest {{shown}} of {{count}}.', { shown: data.items.length, count: data.count })}</p>
        )}
      </Card>
    </div>
  );
}

function Row({ item, to, approve }: { item: ApprovalItem; to: string; approve: number | null }) {
  const { t } = useTranslation();
  const old = isOld(item.since);
  const resume = useApiMutation(() => api.post(`/jobs/${approve}/resume/approve`), { invalidate: [APPROVALS_KEY, ['jobs'], ['job', String(approve)]] });

  return (
    <li className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:gap-4">
      <Link to={to} className="group min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          {item.ref && <span className="font-semibold text-slate-900 group-hover:text-brand-700">{item.ref}</span>}
          {item.title && <span className="text-slate-700">{item.title}</span>}
          {item.city && <span className="text-xs text-slate-400">{item.city}</span>}
        </p>
        <p className="mt-0.5 truncate text-xs text-slate-500">
          {[item.person, item.note && `“${item.note}”`].filter(Boolean).join(' · ') || '—'}
        </p>
      </Link>
      {item.amount !== null && <span className="text-sm font-semibold tabular-nums text-slate-900">{money(item.amount)}</span>}
      <span className={cn('inline-flex shrink-0 items-center gap-1 text-xs font-medium', old ? 'text-red-700' : 'text-slate-500')} title={t('approvals.waitingSince', 'Waiting since {{when}}', { when: dateTime(item.since) })}>
        <Hourglass className="h-3.5 w-3.5" />
        {item.since ? relative(item.since) : '—'}
      </span>
      <div className="flex shrink-0 items-center gap-2">
        {approve !== null && (
          <Button size="sm" icon={<Check className="h-4 w-4" />} loading={resume.isPending} onClick={() => resume.mutate(undefined)}>
            {t('approvals.approveResume', 'Approve')}
          </Button>
        )}
        <Link to={to} className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50">
          {t('approvals.open', 'Open')} <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </li>
  );
}
