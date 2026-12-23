import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Phone, UserRound } from 'lucide-react';
import { api, type Paginated } from '@/lib/api';
import { date, money } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Invoice } from '@/lib/types';
import { Badge, Card, DataTable, EmptyState, PageHeader, QueryState, StatCard } from '@/components/ui';
import { StatusBadge } from '@/components/domain';

const DAY = 86_400_000;
const ageDays = (i: Invoice) => Math.max(0, Math.floor((Date.now() - new Date(i.generated_at).getTime()) / DAY));
// Same buckets as the Customer dues list (LedgerService::receivables).
const BUCKETS = [
  { label: '0–30 days', max: 30, bar: 'bg-emerald-500', tone: 'green' as const },
  { label: '31–60 days', max: 60, bar: 'bg-amber-400', tone: 'amber' as const },
  { label: '61–90 days', max: 90, bar: 'bg-orange-500', tone: 'amber' as const },
  { label: 'Over 90 days', max: Infinity, bar: 'bg-red-600', tone: 'red' as const },
];
const bucketOf = (days: number) => BUCKETS.findIndex((b) => days <= b.max);

/** One customer's unpaid bills on their own page: what each bill is for (job / counter), how old it is and what is left. */
export default function CustomerDuesPage() {
  const { customerId } = useParams();
  const q = useQuery({
    queryKey: ['invoices', 'due', customerId],
    // shortcut: the API returns at most 50 bills a page (newest first); a customer with more sees a note and a link to the full list.
    queryFn: () => api.get<Paginated<Invoice>>('/invoices', { customer_id: customerId, payment_status: 'unpaid,partial', per_page: 50 }),
  });
  // Oldest first: that is the one to chase.
  const bills = (q.data?.data ?? []).slice().sort((a, b) => a.generated_at.localeCompare(b.generated_at));
  const customer = bills[0]?.customer;
  const due = bills.reduce((s, i) => s + i.balance_amount, 0);
  const billed = bills.reduce((s, i) => s + i.total_amount, 0);
  const paid = bills.reduce((s, i) => s + i.paid_amount, 0);
  const oldest = bills.length ? ageDays(bills[0]) : 0;
  const byBucket = BUCKETS.map((_, k) => bills.filter((i) => bucketOf(ageDays(i)) === k).reduce((s, i) => s + i.balance_amount, 0));
  const total = q.data?.meta.total ?? 0;

  return (
    <>
      <PageHeader
        back={
          <Link to="/accounts/receivables" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
            <ArrowLeft className="h-4 w-4" /> Customer dues
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-3">
            {customer?.name ?? 'Customer'}
            {bills.some((i) => i.is_credit) && <Badge tone="violet">Credit customer</Badge>}
          </span>
        }
        description={bills.length ? `${bills.length} unpaid bill${bills.length === 1 ? '' : 's'}. Open a bill to record a payment, send a reminder or show a UPI QR.` : undefined}
        actions={
          <>
            {customer?.phone && (
              <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <Phone className="h-4 w-4" /> {customer.phone}
              </a>
            )}
            <Link to={`/customers/${customerId}`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <UserRound className="h-4 w-4" /> Customer profile
            </Link>
          </>
        }
      />
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        {!bills.length ? (
          <Card>
            <EmptyState title="Nothing due" message="This customer has no unpaid bills." />
          </Card>
        ) : (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Total due" value={money(due)} tone="red" />
              <StatCard label="Unpaid bills" value={bills.length} hint={`${bills.filter((i) => i.payment_status === 'partial').length} part paid`} tone="slate" />
              <StatCard label="Oldest bill" value={`${oldest} day${oldest === 1 ? '' : 's'}`} hint={date(bills[0].generated_at)} tone={BUCKETS[bucketOf(oldest)].tone} />
              <StatCard label="Paid so far" value={money(paid)} hint={`of ${money(billed)} billed`} tone="green" />
            </div>

            <Card title="How long it has been due" className="mb-6">
              <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
                {byBucket.map((v, k) => v > 0 && <div key={k} className={BUCKETS[k].bar} style={{ width: `${(v / due) * 100}%` }} title={`${BUCKETS[k].label}: ${money(v)}`} />)}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {BUCKETS.map((b, k) => (
                  <div key={b.label} className="flex items-center gap-2">
                    <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', b.bar)} />
                    <dt className="text-slate-500">{b.label}</dt>
                    <dd className={cn('ml-auto tabular-nums', byBucket[k] ? 'font-medium text-slate-900' : 'text-slate-300')}>{byBucket[k] ? money(byBucket[k]) : '—'}</dd>
                  </div>
                ))}
              </dl>
            </Card>

            <Card padded={false} title="Unpaid bills">
              <DataTable
                rows={bills}
                rowClassName={(i) => (ageDays(i) > 90 ? 'bg-red-50/40' : undefined)}
                columns={[
                  {
                    key: 'no',
                    header: 'Invoice',
                    render: (i) => (
                      <div>
                        <Link to={`/invoices/${i.id}`} className="font-medium text-brand-700 hover:underline">
                          {i.invoice_number}
                        </Link>
                        {i.is_credit && <Badge tone="violet" className="ml-2">Credit</Badge>}
                      </div>
                    ),
                  },
                  {
                    key: 'job',
                    header: 'Job',
                    render: (i) =>
                      i.job ? (
                        <Link to={`/jobs/${i.job.id}`} className="font-medium text-brand-700 hover:underline">
                          {i.job.crm_call_id}
                        </Link>
                      ) : (
                        <span className="text-slate-500">Counter bill</span>
                      ),
                  },
                  { key: 'tech', header: 'Technician', hideOnMobile: true, render: (i) => i.job?.technician?.name ?? <span className="text-slate-300">—</span> },
                  { key: 'date', header: 'Bill date', hideOnMobile: true, render: (i) => date(i.generated_at) },
                  {
                    key: 'age',
                    header: 'Due for',
                    render: (i) => {
                      const d = ageDays(i);
                      return <Badge tone={BUCKETS[bucketOf(d)].tone}>{d} day{d === 1 ? '' : 's'}</Badge>;
                    },
                  },
                  { key: 'total', header: 'Bill total', hideOnMobile: true, className: 'text-right tabular-nums', headerClassName: 'text-right', render: (i) => money(i.total_amount) },
                  { key: 'paid', header: 'Paid', hideOnMobile: true, className: 'text-right tabular-nums text-emerald-700', headerClassName: 'text-right', render: (i) => (i.paid_amount ? money(i.paid_amount) : <span className="text-slate-300">—</span>) },
                  { key: 'bal', header: 'Balance', className: 'text-right tabular-nums font-semibold text-red-700', headerClassName: 'text-right', render: (i) => money(i.balance_amount) },
                  { key: 's', header: '', render: (i) => <StatusBadge status={i.payment_status} /> },
                ]}
              />
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
                <span className="text-slate-500">
                  {total > bills.length ? (
                    <>
                      Showing the newest {bills.length} of {total} bills.{' '}
                      <Link to={`/customers/${customerId}`} className="font-medium text-brand-700 hover:underline">
                        See all on the customer profile
                      </Link>
                    </>
                  ) : (
                    `${bills.length} bill${bills.length === 1 ? '' : 's'}`
                  )}
                </span>
                <span className="font-semibold tabular-nums text-red-700">Total due {money(due)}</span>
              </div>
            </Card>
          </>
        )}
      </QueryState>
    </>
  );
}
