import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Clock3, Inbox, Phone, ReceiptText, Send, Store, UserRound, Wallet } from 'lucide-react';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useApiMutation } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Invoice, Payment } from '@/lib/types';
import { Badge, Button, Card, DataTable, EmptyState, QueryState } from '@/components/ui';
import { MethodLabel } from '@/components/domain';
import { RecordPayment } from '@/pages/invoices/PaymentDialogs';

const DAY = 86_400_000;
const ageDays = (i: Invoice) => Math.max(0, Math.floor((Date.now() - new Date(i.generated_at).getTime()) / DAY));
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
// Age badge colours, same periods as the Customer dues list (LedgerService::receivables).
const BUCKETS = [
  { max: 30, tone: 'green' as const },
  { max: 60, tone: 'amber' as const },
  { max: 90, tone: 'amber' as const },
  { max: Infinity, tone: 'red' as const },
];
const bucketOf = (n: number) => BUCKETS.findIndex((b) => n <= b.max);
const outline = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50';

type PaymentRow = Payment & { invoice?: { id: number; invoice_number: string } };

/** One customer's unpaid bills on their own page: how much, how long it has been due, and collecting it. */
export default function CustomerDuesPage() {
  const { customerId } = useParams();
  const { can } = useAuth();
  const canCollect = can('payments.record');
  const qc = useQueryClient();
  const [paying, setPaying] = useState<Invoice | null>(null);

  const q = useQuery({
    queryKey: ['invoices', 'due', customerId],
    // shortcut: the API returns at most 50 bills a page (newest first); a customer with more sees a note and a link to their profile.
    queryFn: () => api.get<Paginated<Invoice>>('/invoices', { customer_id: customerId, payment_status: 'unpaid,partial', per_page: 50 }),
  });
  // Oldest first: that is the one to chase.
  const bills = (q.data?.data ?? []).slice().sort((a, b) => a.generated_at.localeCompare(b.generated_at));
  const customer = bills[0]?.customer;
  const oldest = bills[0];
  const due = bills.reduce((s, i) => s + i.balance_amount, 0);
  const billed = bills.reduce((s, i) => s + i.total_amount, 0);
  const paid = bills.reduce((s, i) => s + i.paid_amount, 0);
  const total = q.data?.meta.total ?? 0;

  const closePayment = () => {
    setPaying(null);
    qc.invalidateQueries({ queryKey: ['payments'] });
  };

  return (
    <>
      <nav className="mb-4 flex items-center gap-2 text-sm" aria-label="Breadcrumb">
        <Link to="/accounts/receivables" className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" aria-label="Back to Customer dues">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <Link to="/accounts" className="text-slate-500 hover:text-slate-700">Accounts</Link>
        <ChevronRight className="h-4 w-4 text-slate-400" />
        <Link to="/accounts/receivables" className="font-medium text-slate-900 hover:underline">Customer dues</Link>
      </nav>

      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <Store className="h-8 w-8" />
            </span>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold text-slate-900">
                {customer?.name ?? 'Customer'}
                {bills.some((i) => i.is_credit) && <Badge tone="blue">Credit customer</Badge>}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                {customer?.phone && (
                  <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1.5 hover:text-brand-700">
                    <Phone className="h-4 w-4" /> {customer.phone}
                  </a>
                )}
                {customer?.phone && <span className="h-4 w-px bg-slate-300" aria-hidden />}
                <span>{plural(total || bills.length, 'unpaid invoice')}</span>
              </p>
            </div>
          </div>
          <Link to={`/customers/${customerId}`} className={cn(outline, 'px-4 py-2 text-sm')}>
            <UserRound className="h-4 w-4" /> Customer profile
          </Link>
        </div>

        {!oldest ? (
          <Card>
            <EmptyState title="Nothing due" message="This customer has no unpaid bills." />
          </Card>
        ) : (
          <div className="space-y-6">
            <dl className="flex flex-wrap divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white py-3 text-sm shadow-card">
              {[
                ['Total billed', money(billed), 'text-slate-900'],
                ['Paid', money(paid), paid ? 'text-emerald-700' : 'text-slate-400'],
                ['Outstanding', money(due), 'text-red-700'],
                ['Oldest bill', `Due for ${days(ageDays(oldest))}`, ageDays(oldest) > 90 ? 'text-red-700' : 'text-slate-900'],
              ].map(([k, v, tone]) => (
                <div key={k} className="min-w-[9rem] flex-1 px-4 py-1">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className={cn('font-semibold tabular-nums', tone)}>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="min-w-0">
              <Card
                padded={false}
                title={<span>Unpaid invoices <span className="font-normal text-slate-400">({bills.length})</span></span>}
                actions={<span className="rounded-lg bg-red-50 px-2.5 py-1 text-sm font-semibold tabular-nums text-red-700">Total due {money(due)}</span>}
              >
                <DataTable
                  rows={bills}
                  rowClassName={(i) => (ageDays(i) > 90 ? 'bg-red-50/40' : undefined)}
                  columns={[
                    {
                      key: 'no',
                      header: 'Invoice',
                      render: (i) => (
                        <div className="flex items-start gap-3">
                          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                            <ReceiptText className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 space-y-0.5 whitespace-nowrap">
                            <p className="flex items-center gap-2">
                              <Link to={`/invoices/${i.id}`} className="font-semibold text-brand-700 hover:underline">
                                {i.invoice_number}
                              </Link>
                              {i.is_credit && <Badge tone="violet">Credit</Badge>}
                            </p>
                            {i.job ? (
                              <>
                                <p className="text-xs text-slate-500">
                                  Job{' '}
                                  <Link to={`/jobs/${i.job.id}`} className="font-medium text-brand-700 hover:underline">
                                    {i.job.crm_call_id}
                                  </Link>
                                </p>
                                {i.job.technician && <p className="text-xs text-slate-500">Technician {i.job.technician.name}</p>}
                              </>
                            ) : (
                              <p className="text-xs text-slate-500">Counter bill</p>
                            )}
                          </div>
                        </div>
                      ),
                    },
                    {
                      key: 'age',
                      header: 'Billed',
                      render: (i) => {
                        const d = ageDays(i);
                        return (
                          <div className="space-y-1">
                            <p className="whitespace-nowrap text-slate-700">{date(i.generated_at)}</p>
                            <Badge tone={BUCKETS[bucketOf(d)].tone}>Due for {days(d)}</Badge>
                          </div>
                        );
                      },
                    },
                    { key: 'total', header: 'Total', hideOnMobile: true, className: 'text-right tabular-nums', headerClassName: 'text-right', render: (i) => money(i.total_amount) },
                    { key: 'paid', header: 'Paid', hideOnMobile: true, className: 'text-right tabular-nums', headerClassName: 'text-right', render: (i) => (i.paid_amount ? money(i.paid_amount) : <span className="text-slate-400">{money(0)}</span>) },
                    { key: 'bal', header: 'Balance', className: 'text-right tabular-nums font-bold text-red-700', headerClassName: 'text-right', render: (i) => money(i.balance_amount) },
                    ...(canCollect ? [{ key: 'act', header: 'Action', render: (i: Invoice) => <RowActions invoice={i} onPay={() => setPaying(i)} /> }] : []),
                  ]}
                />
                {total > bills.length && (
                  <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
                    Showing the newest {bills.length} of {total} unpaid bills.{' '}
                    <Link to={`/customers/${customerId}`} className="font-medium text-brand-700 hover:underline">
                      See all on the customer profile
                    </Link>
                  </p>
                )}
              </Card>
            </div>
            {canCollect && <PaymentHistory customerId={customerId!} />}
          </div>
        )}
      </QueryState>
      {paying && <RecordPayment invoice={paying} onClose={closePayment} />}
    </>
  );
}

function RowActions({ invoice, onPay }: { invoice: Invoice; onPay: () => void }) {
  const remind = useApiMutation(() => api.post<{ message: string }>(`/invoices/${invoice.id}/remind`));
  return (
    <div className="flex items-center gap-2">
      <Button size="sm" variant="success" icon={<Wallet className="h-4 w-4" />} onClick={onPay}>
        Receive payment
      </Button>
      {invoice.customer?.phone && (
        <Button size="sm" variant="secondary" icon={<Send className="h-4 w-4" />} loading={remind.isPending} onClick={() => remind.mutate(undefined)} aria-label={`Send a reminder for ${invoice.invoice_number}`}>
          Remind
        </Button>
      )}
    </div>
  );
}

/** Latest payments on any of this customer's bills, paid or not. */
function PaymentHistory({ customerId }: { customerId: string }) {
  const q = useQuery({
    queryKey: ['payments', 'customer', customerId],
    queryFn: () => api.get<Paginated<PaymentRow>>('/payments', { customer_id: customerId, per_page: 10 }),
  });
  const rows = q.data?.data ?? [];
  return (
    <Card title={<span className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-brand-600" /> Payment history</span>}>
      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        {!rows.length ? (
          <div className="flex items-center gap-3 text-sm">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <Inbox className="h-5 w-5" />
            </span>
            <div>
              <p className="font-medium text-slate-700">No payments recorded yet</p>
              <p className="text-xs text-slate-500">Payments on this customer’s bills will show here.</p>
            </div>
          </div>
        ) : (
          <ul className="-my-2 divide-y divide-slate-100">
            {rows.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    <MethodLabel method={p.method} />
                    {p.invoice && (
                      <>
                        {' on '}
                        <Link to={`/invoices/${p.invoice.id}`} className="text-brand-700 hover:underline">
                          {p.invoice.invoice_number}
                        </Link>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.paid_at ? date(p.paid_at) : 'No date'}
                    {p.collector ? `, collected by ${p.collector.name}` : ''}
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-emerald-700">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Card>
  );
}
