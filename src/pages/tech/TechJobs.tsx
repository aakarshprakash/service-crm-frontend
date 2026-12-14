import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useListQuery } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { unitLabel, type Job, type JobStatus } from '@/lib/types';
import { Card, EmptyState, Pagination, SearchInput, Tabs } from '@/components/ui';
import { PriorityBadge, StatusBadge } from '@/components/domain';

export default function TechJobs() {
  const { t } = useTranslation();
  // Default tab is "All", so a technician who never touches the tabs still sees every job: the ones still to do
  // first, completed and cancelled after. A search looks across every status too.
  const list = useListQuery<Job>('tech-jobs', '/jobs', { sort: 'scheduled' }, (f) => {
    const all = !!f.search || !f.status || f.status === 'all';
    return { ...f, status: all ? undefined : f.status, sort: all ? 'work' : f.sort };
  });
  const counts = useQuery({ queryKey: ['tech-job-counts'], queryFn: () => api.get<Envelope<Record<JobStatus, number>>>('/jobs/counts').then((r) => r.data) });
  const status = (list.filters.status ?? 'all') as JobStatus | 'all';
  const total = counts.data ? Object.values(counts.data).reduce((a, b) => a + b, 0) : undefined;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-xl font-bold text-navy-900">{t('nav.myJobs')}</h1>
      <SearchInput value={list.filters.search ?? ''} onChange={(v) => list.setFilter('search', v)} placeholder={t('tech.searchJobs')} className="mb-3" />
      {!list.filters.search && (
        <Tabs
          className="mb-3"
          value={status}
          onChange={(v) => list.setFilter('status', v === 'all' ? null : v)}
          tabs={[
            { value: 'all' as const, label: t('common.all'), count: total },
            ...(['open', 'in_progress', 'pending', 'part_pending', 'cancel_requested', 'completed'] as JobStatus[]).map((s) => ({ value: s, label: t(`status.${s}`), count: counts.data?.[s] })),
          ]}
        />
      )}
      <Card padded={false}>
        {list.isLoading ? (
          <div className="h-40 animate-pulse" />
        ) : !list.data?.data.length ? (
          <EmptyState title={t('tech.noJobs')} message={t('tech.noJobsHint')} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.data.data.map((j) => (
              <li key={j.id}>
                <Link to={`/tech/jobs/${j.id}`} className="block px-4 py-3 hover:bg-slate-50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{j.crm_call_id}</span>
                    <span className="flex gap-1">
                      <PriorityBadge priority={j.priority} />
                      <StatusBadge status={j.status} />
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-800">{j.customer?.name} · {j.customer?.phone}</p>
                  <p className="truncate text-xs text-slate-500">
                    {unitLabel(j.customer_product)} {j.complaint_type?.name && `· ${j.complaint_type.name}`}
                  </p>
                  <p className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="h-3 w-3" /> {j.customer?.city ?? '—'}
                    </span>
                    <span>{dateTime(j.scheduled_at)}</span>
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pagination meta={list.data?.meta} onPage={(p) => list.setFilter('page', String(p))} />
      </Card>
    </div>
  );
}
