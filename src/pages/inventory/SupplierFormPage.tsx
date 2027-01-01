import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { Card, Field, Input, PageHeader, QueryState } from '@/components/ui';
import { BackLink, SaveBar, type Supplier } from './shared';

const BACK = '/inventory?tab=suppliers';

/** Add a supplier, or change one, on its own page. */
export default function SupplierFormPage() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['supplier', id], queryFn: () => api.get<Envelope<Supplier>>(`/suppliers/${id}`).then((r) => r.data), enabled: !!id });
  if (!id) return <SupplierForm supplier={null} />;
  return (
    <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
      {q.data && <SupplierForm supplier={q.data} />}
    </QueryState>
  );
}

function SupplierForm({ supplier }: { supplier: Supplier | null }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: supplier?.name ?? '', contact: supplier?.contact ?? '', phone: supplier?.phone ?? '', email: supplier?.email ?? '', gstin: supplier?.gstin ?? '' });
  const m = useApiMutation(() => (supplier ? api.patch(`/suppliers/${supplier.id}`, form) : api.post('/suppliers', form)), {
    invalidate: [['suppliers'], ['suppliers-all'], ['supplier']],
    toastValidation: false,
    onSuccess: () => navigate(BACK, { replace: true }),
  });
  const e = (n: string) => fieldError(m.error, n);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    m.mutate(undefined);
  };

  return (
    <form onSubmit={submit}>
      <PageHeader back={<BackLink to={BACK}>Suppliers</BackLink>} title={supplier ? `Edit ${supplier.name}` : 'Add supplier'} description="Who you buy spares from. Pick them when you record a stock in." />
      <Card>
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <Field label="Name" required error={e('name')} className="sm:col-span-2">
            <Input value={form.name} onChange={(ev) => setForm({ ...form, name: ev.target.value })} autoFocus={!supplier} />
          </Field>
          <Field label="Contact person" error={e('contact')}>
            <Input value={form.contact} onChange={(ev) => setForm({ ...form, contact: ev.target.value })} />
          </Field>
          <Field label="Phone" error={e('phone')}>
            <Input type="tel" value={form.phone} onChange={(ev) => setForm({ ...form, phone: ev.target.value })} />
          </Field>
          <Field label="Email" error={e('email')}>
            <Input type="email" value={form.email} onChange={(ev) => setForm({ ...form, email: ev.target.value })} />
          </Field>
          <Field label="GSTIN" error={e('gstin')}>
            <Input value={form.gstin} onChange={(ev) => setForm({ ...form, gstin: ev.target.value.toUpperCase() })} maxLength={15} />
          </Field>
        </div>
      </Card>
      <SaveBar back={BACK} saving={m.isPending} label={supplier ? 'Save changes' : 'Add supplier'} />
    </form>
  );
}
