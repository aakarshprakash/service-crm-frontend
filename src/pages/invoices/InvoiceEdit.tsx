import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useLookups } from '@/lib/hooks';
import type { Invoice } from '@/lib/types';
import { EmptyState, QueryState } from '@/components/ui';
import WalkInBill from './WalkInBill';

/** Edit a bill on the same screen as a new one, while an admin has switched editing on in Settings. */
export default function InvoiceEdit() {
  const { id } = useParams();
  const { data: lookups } = useLookups();
  const q = useQuery({ queryKey: ['invoice', id], queryFn: () => api.get<Envelope<Invoice>>(`/invoices/${id}`).then((r) => r.data) });

  if (lookups && !lookups.invoice_edit) {
    return (
      <EmptyState
        title="Editing invoices is switched off"
        message="An admin can switch it on under Settings → Preferences."
        action={<Link to={`/invoices/${id}`} className="text-sm font-medium text-brand-700 hover:underline">Back to the invoice</Link>}
      />
    );
  }
  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {/* Keyed by the bill, so the form starts from its saved lines. */}
      {q.data && <WalkInBill key={q.data.id} invoice={q.data} />}
    </QueryState>
  );
}
