import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation, useLookups, useStaffOptions } from '@/lib/hooks';
import { fromLocalInput, toLocalInput } from '@/lib/format';
import { unitLabel, type Customer, type CustomerProduct, type Job } from '@/lib/types';
import { Button, Combobox, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { RichTextField } from '@/components/RichText';
import { ModelField, ProductCategoryField, ProductFields, emptyProduct, productPayload, unitDraft, type ProductDraft } from '@/pages/customers/CustomerForm';
import { Hint } from '@/components/tutorial';
import { JobPhotosEditor } from './JobPhotos';
import { useDropApproval } from '@/pages/approvals/useApprovals';

/** The dialogs opened from the job detail page. Each one does one job-level action. */

/** Fill in the unit's model once it is known (the job was logged without it). */
export function SetModelDialog({ job, unit, onClose }: { job: Job; unit: CustomerProduct; onClose: () => void }) {
  const [draft, setDraft] = useState<ProductDraft>(unitDraft(unit));
  const m = useApiMutation((body: object) => api.patch(`/customers/${job.customer_id}/products/${unit.id}`, body), {
    invalidate: [['job', String(job.id)], ['customer', String(job.customer_id)], ['lookups']],
    onSuccess: onClose,
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Set the unit’s model"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={m.isPending} disabled={!draft.model_no.trim()} onClick={() => m.mutate(productPayload(draft))}>Save model</Button>
        </>
      }
    >
      <ModelField value={draft.model_no} onChange={(v) => setDraft({ ...draft, model_no: v })} brandId={draft.brand_id} error={m.error instanceof ApiError ? m.error.field('model_no') : undefined} />
    </Modal>
  );
}

/** Corrects the job's own details. Time and technician have their own dialogs because they notify people. */
export function EditJobDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const s = (v: number | null | undefined) => (v == null ? '' : String(v));
  const unit = job.customer_product;
  // The product was logged with just its brand; model, serial and warranty are completed here.
  const [product, setProduct] = useState<ProductDraft>(unitDraft(unit));
  // Which of the customer's units the job is for: logged against the wrong AC, it can be switched here.
  // null = a unit the customer doesn't have on record yet.
  const [unitId, setUnitId] = useState<number | null>(job.customer_product_id ?? null);
  const customerUnits = useQuery({
    queryKey: ['customer', String(job.customer_id)],
    queryFn: () => api.get<Envelope<{ customer: Customer & { products?: CustomerProduct[] } }>>(`/customers/${job.customer_id}`).then((r) => r.data),
  });
  const units = customerUnits.data?.customer.products ?? (unit ? [unit] : []);
  const pickUnit = (value: string) => {
    const chosen = value === 'new' ? null : units.find((u) => String(u.id) === value) ?? null;
    setUnitId(chosen?.id ?? null);
    setProduct(chosen ? unitDraft(chosen) : { ...emptyProduct });
  };
  const [form, setForm] = useState({
    external_call_id: job.external_call_id ?? '',
    complaint_type_id: s(job.complaint_type_id),
    complaint_summary_id: s(job.complaint_summary_id),
    complaint_details: job.complaint_details_html ?? job.complaint_details ?? '',
    product_category: job.product_category ?? '',
    customer_satisfaction_code: job.customer_satisfaction_code ?? '',
    priority: job.priority as string,
    call_type: job.call_type,
    service_location_id: s(job.service_location_id),
    branch_id: s(job.branch_id),
  });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  // A completed job is corrected in place: it stays completed, and the reason goes in its activity.
  const completed = job.status === 'completed';
  const [reason, setReason] = useState('');
  const summaries = useMemo(
    () => (lookups?.complaint_summaries ?? [])
      .filter((c) => !form.complaint_type_id || !c.complaint_type_id || c.complaint_type_id === Number(form.complaint_type_id))
      .map((c) => ({ value: String(c.id), label: c.name })),
    [lookups, form.complaint_type_id],
  );
  const id = (v: string) => (v ? Number(v) : null);
  const qc = useQueryClient();
  const m = useApiMutation(
    async (body: object) => {
      // 1. Save the unit: the chosen one only if its details were changed, or record a new one.
      let productId = unitId;
      const hasProduct = product.brand_id || product.model_no.trim() || product.category_id || product.serial_no.trim();
      const saved = units.find((u) => u.id === productId);
      if (productId) {
        if (!saved || JSON.stringify(unitDraft(saved)) !== JSON.stringify(product)) await api.patch(`/customers/${job.customer_id}/products/${productId}`, productPayload(product));
      } else if (hasProduct) {
        productId = (await api.post<Envelope<CustomerProduct>>(`/customers/${job.customer_id}/products`, productPayload(product))).data.id;
      }
      // 2. Save the job.
      return api.patch(`/jobs/${job.id}`, { ...body, customer_product_id: productId ?? null });
    },
    {
      invalidate: [['job', String(job.id)], ['jobs'], ['lookups']],
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['customer', String(job.customer_id)] });
        onClose();
      },
    },
  );
  const f = (k: string) => fieldError(m.error, k);

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`Edit ${job.crm_call_id}`}
      description={completed ? 'The job stays completed. Your reason is kept in the job’s activity.' : 'Use Reschedule to change the visit time and Assign to change the technician.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={m.isPending}
            disabled={completed && !reason.trim()}
            onClick={() =>
              m.mutate({
                ...form,
                reason: completed ? reason.trim() : undefined,
                // Portal jobs keep their call type: it can't be picked by hand.
                call_type: form.call_type === job.call_type ? undefined : form.call_type,
                complaint_type_id: id(form.complaint_type_id),
                complaint_summary_id: id(form.complaint_summary_id),
                service_location_id: id(form.service_location_id),
                branch_id: id(form.branch_id),
                complaint_details: form.complaint_details || null,
                // Sent only when changed, so saving other details never trips over the number.
                external_call_id: form.external_call_id.trim() === (job.external_call_id ?? '') ? undefined : form.external_call_id.trim() || null,
                product_category: form.product_category.trim() || null,
                customer_satisfaction_code: form.customer_satisfaction_code.trim() || null,
              })
            }
          >
            Save changes
          </Button>
        </>
      }
    >
      {completed && (
        <Field label="Why is this completed job being edited?" required error={f('reason')} className="mb-5">
          <Textarea autoFocus rows={2} maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Serial number entered wrongly" />
        </Field>
      )}
      <Field label="External CRM call ID" error={f('external_call_id')} hint={`The brand’s complaint number, if any. It must not be on another job. The job number ${job.crm_call_id} stays the same.`} className="mb-5 sm:max-w-sm">
        <Input value={form.external_call_id} onChange={(e) => set('external_call_id', e.target.value)} maxLength={50} autoComplete="off" />
      </Field>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Product details</p>
      {units.length > 0 && (
        <Field label="Which unit is this job for?" error={f('customer_product_id')} hint={units.length > 1 ? 'The customer has more than one unit: pick the right one before changing its details.' : undefined} className="mb-4 sm:max-w-md">
          <Select value={unitId === null ? 'new' : String(unitId)} onChange={(e) => pickUnit(e.target.value)}>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {unitLabel(u)}
                {u.serial_no ? ` · S/N ${u.serial_no}` : ''}
              </option>
            ))}
            <option value="new">A different unit (new)</option>
          </Select>
        </Field>
      )}
      <ProductFields
        value={product}
        onChange={setProduct}
        error={m.error instanceof ApiError ? m.error : null}
        title={null}
        extra={<ProductCategoryField value={form.product_category} onChange={(v) => set('product_category', v)} error={f('product_category')} />}
      />
      <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-slate-500">Complaint & job</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Service type" error={f('complaint_type_id')}>
          <Combobox
            value={form.complaint_type_id}
            onChange={(v) => setForm((x) => ({ ...x, complaint_type_id: v, complaint_summary_id: '' }))}
            options={(lookups?.complaint_types ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
            placeholder="Select…"
            aria-label="Service type"
            searchable
          />
        </Field>
        <Field label="Breakdown / complaint summary" error={f('complaint_summary_id')}>
          <Combobox value={form.complaint_summary_id} onChange={(v) => set('complaint_summary_id', v)} options={summaries} placeholder={summaries.length ? 'Select…' : 'None configured'} disabled={!summaries.length} aria-label="Complaint summary" searchable />
        </Field>
        <Field label="Job summary" className="sm:col-span-2" error={f('complaint_details')}>
          <RichTextField value={form.complaint_details} onChange={(html) => set('complaint_details', html)} />
        </Field>
        <Field label="Customer Satisfaction Code" className="sm:col-span-2" error={f('customer_satisfaction_code')} hint="Given by the customer. The technician usually enters it.">
          <Input value={form.customer_satisfaction_code} onChange={(e) => set('customer_satisfaction_code', e.target.value)} maxLength={50} autoComplete="off" />
        </Field>
        <Field label="Priority" required>
          <Select value={form.priority} onChange={(e) => set('priority', e.target.value)}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </Select>
        </Field>
        <Field label="Call type" required error={f('call_type')}>
          <Select value={form.call_type} onChange={(e) => set('call_type', e.target.value)}>
            <option value="crm_call">CRM call</option>
            <option value="walk_in">Walk-in</option>
            <option value="referral">Referral</option>
            {form.call_type === 'portal' && <option value="portal">Customer portal</option>}
          </Select>
        </Field>
        {(lookups?.service_locations.length ?? 0) > 0 && (
          <Field label="Service location" error={f('service_location_id')}>
            <Select value={form.service_location_id} onChange={(e) => set('service_location_id', e.target.value)}>
              <option value="">Not specified</option>
              {lookups?.service_locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {(lookups?.branches.length ?? 0) > 1 && (
          <Field label="Branch" error={f('branch_id')}>
            <Select value={form.branch_id} onChange={(e) => set('branch_id', e.target.value)}>
              <option value="">Not specified</option>
              {lookups?.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <p className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-slate-500">Photos</p>
      <JobPhotosEditor job={job} />
    </Modal>
  );
}

/** Technicians as searchable options, on-duty first, with their current workload. */
function useTechOptions() {
  const { data: techs } = useStaffOptions('technician');
  return useMemo(
    () => [...(techs ?? [])]
      .sort((a, b) => Number(b.punch_status === 'in') - Number(a.punch_status === 'in') || a.name.localeCompare(b.name))
      .map((t) => ({
        value: String(t.id),
        label: t.name,
        hint: [t.punch_status === 'in' ? 'On duty' : 'Off duty', t.open_jobs !== undefined ? `${t.open_jobs} open job${t.open_jobs === 1 ? '' : 's'}` : null].filter(Boolean).join(' · '),
        group: t.punch_status === 'in' ? 'On duty' : 'Off duty',
      })),
    [techs],
  );
}

export function AssignDialog({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const techOptions = useTechOptions();
  const [tech, setTech] = useState(String(job.assigned_technician_id ?? ''));
  const [when, setWhen] = useState(toLocalInput(job.scheduled_at));
  const m = useApiMutation((body: object) => api.patch(`/jobs/${job.id}/assign`, body), { invalidate: [['job', String(job.id)], ['jobs'], ['approvals']], onSuccess: onClose });
  const auto = useApiMutation(() => api.post(`/jobs/${job.id}/auto-assign`), { toastValidation: false, invalidate: [['job', String(job.id)], ['jobs'], ['approvals']], onSuccess: onClose });
  const unassign = useApiMutation(() => api.post(`/jobs/${job.id}/unassign`), { invalidate: [['job', String(job.id)], ['jobs'], ['job-quick-counts']], onSuccess: onClose });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={job.technician ? 'Reassign technician' : 'Assign technician'}
      description="The technician gets a push notification and the customer an SMS/WhatsApp update."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {job.technician && job.status !== 'in_progress' && (
            <Hint text="Takes the job back without giving it to anyone else. The technician is notified; the customer isn’t messaged.">
              <Button variant="danger" loading={unassign.isPending} onClick={() => unassign.mutate(undefined)}>
                Unassign
              </Button>
            </Hint>
          )}
          <Hint text="Picks the technician linked to this job’s service location (or its branch, if it has no location) who has the fewest open jobs.">
            <Button variant="secondary" loading={auto.isPending} onClick={() => auto.mutate(undefined)}>
              Auto-assign
            </Button>
          </Hint>
          <Button loading={m.isPending} disabled={!tech || !when} onClick={() => m.mutate({ technician_id: Number(tech), scheduled_at: fromLocalInput(when) })}>
            Assign
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Technician" error={fieldError(m.error, 'technician_id') ?? fieldError(m.error, 'assigned_technician_id') ?? fieldError(m.error, 'technician')}>
          <Combobox value={tech} onChange={setTech} options={techOptions} placeholder="Select technician…" searchPlaceholder="Search technician…" aria-label="Technician" searchable />
        </Field>
        <Field label="Visit date & time" required hint={when ? undefined : 'A technician is assigned with a visit date.'} error={fieldError(m.error, 'scheduled_at') ?? fieldError(auto.error, 'technician')}>
          <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** Parks the job until a part arrives; opened again, it corrects the note. */
export function PartPendingDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const [note, setNote] = useState(job.part_pending_note ?? '');
  const m = useApiMutation((body: object) => api.post(`/jobs/${job.id}/part-pending`, body), { invalidate: [['job', String(job.id)], ['jobs'], ['approvals']], onSuccess: onClose });
  return (
    <Modal
      open
      onClose={onClose}
      title="Waiting for a part"
      description="The job stays open and is listed under Part pending until you mark the part received."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button loading={m.isPending} disabled={!note.trim()} onClick={() => m.mutate({ note: note.trim() })}>
            Save
          </Button>
        </>
      }
    >
      <Field label="Which part is needed?" required error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Textarea autoFocus rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Compressor 1.5 ton, ordered from the dealer on Monday" />
      </Field>
    </Modal>
  );
}

/**
 * Reopens a completed job for more work: another visit or a part. Confirmed with the user's own password.
 * Corrections (serial, model, dates, notes) are made with Edit job and keep the job completed.
 */
export function ReopenDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const [status, setStatus] = useState<'' | 'part_pending' | 'pending'>('');
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const m = useApiMutation((body: object) => api.post(`/jobs/${job.id}/reopen`, body), { toastValidation: false, invalidate: [['job', String(job.id)], ['jobs'], ['job-quick-counts']], onSuccess: onClose });
  return (
    <Modal
      open
      onClose={onClose}
      title="Reopen for more work?"
      description="Only when the technician has to go back or a part is needed. To correct a detail such as the serial number, model or a date, close this and use Edit job: the job stays completed."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button loading={m.isPending} disabled={!status || !note.trim() || !password} onClick={() => m.mutate({ status, note: note.trim(), password })}>
            Reopen job
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="What is needed?" required error={fieldError(m.error, 'status')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as '' | 'part_pending' | 'pending')}>
            <option value="">Choose…</option>
            <option value="part_pending">A part – waiting for a part</option>
            <option value="pending">Another visit – the problem isn’t fixed</option>
          </Select>
        </Field>
        <Field label={status === 'part_pending' ? 'Which part is needed?' : 'What still needs doing?'} required error={fieldError(m.error, 'note')}>
          <Textarea autoFocus rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={status === 'part_pending' ? 'e.g. Compressor 1.5 ton, ordered from the dealer' : 'e.g. Customer says the unit is still not cooling'} />
        </Field>
        <Field label="Your password" required hint="To confirm it's you." error={fieldError(m.error, 'password')}>
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

const STATUS_CHOICES = [
  ['open', 'Open – not visited yet'],
  ['pending', 'Pending – needs another visit'],
  ['part_pending', 'Part pending – waiting for a part'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
] as const;

/** Settings → Preferences → Jobs can let the office set a job's status itself, e.g. close a job reopened only to fix a detail. */
export function SetStatusDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const choices = STATUS_CHOICES.filter(([value]) => value !== job.status);
  const [status, setStatus] = useState<string>(job.status === 'completed' ? 'pending' : 'completed');
  const [reason, setReason] = useState('');
  const m = useApiMutation((body: object) => api.post(`/jobs/${job.id}/status`, body), { toastValidation: false, invalidate: [['job', String(job.id)], ['jobs'], ['job-quick-counts']], onSuccess: onClose });
  return (
    <Modal
      open
      onClose={onClose}
      title="Change the job’s status"
      description="For corrections, such as completing a job that was reopened only to fix a detail. The technician and customer aren’t messaged. Your reason is kept in the job’s activity."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button loading={m.isPending} disabled={!reason.trim()} onClick={() => m.mutate({ status, reason: reason.trim() })}>
            Change status
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="New status" error={fieldError(m.error, 'status')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            {choices.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason" required error={fieldError(m.error, 'reason')}>
          <Textarea autoFocus rows={2} maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Reopened only to correct the serial number" />
        </Field>
      </div>
    </Modal>
  );
}

export function RescheduleDialog({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const [when, setWhen] = useState(toLocalInput(job.scheduled_at));
  const [reason, setReason] = useState('');
  const m = useApiMutation((body: object) => api.patch(`/jobs/${job.id}/reschedule`, body), { invalidate: [['job', String(job.id)], ['jobs'], ['approvals']], onSuccess: onClose });
  // The same dialog sets the first visit date; it's only a "reschedule" once there is one.
  const first = !job.scheduled_at;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={first ? 'Set visit date' : 'Reschedule visit'}
      description={first || job.status !== 'open' ? 'The assigned technician is notified.' : 'The assigned technician is notified. Moving the visit to another day marks the job Pending.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} disabled={!when} onClick={() => m.mutate({ scheduled_at: fromLocalInput(when), reason })}>
            {first ? 'Save visit date' : 'Reschedule'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="New date & time" required error={fieldError(m.error, 'scheduled_at')}>
          <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </Field>
        <Field label="Reason">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer requested evening slot" maxLength={300} />
        </Field>
      </div>
    </Modal>
  );
}

/** Closes the job as cancelled. It can't be saved without a reason; approving starts from the technician's. */
export function CancelDialog({ job, approving = false, onClose }: { job: Job; approving?: boolean; onClose: () => void }) {
  const [reason, setReason] = useState(approving ? job.cancel_reason ?? '' : '');
  const drop = useDropApproval();
  const m = useApiMutation((body: object) => api.post(`/jobs/${job.id}/cancel${approving ? '/approve' : ''}`, body), { toastValidation: false, invalidate: [['job', String(job.id)], ['jobs'], ['approvals']], onSuccess: () => { drop(job.id); onClose(); } });
  return (
    <Modal
      open
      onClose={onClose}
      title={approving ? 'Approve the cancellation?' : 'Cancel this job?'}
      description={approving ? 'The job closes as cancelled and the technician is told. This can’t be undone.' : 'The job closes as cancelled and any running visit is stopped. This can’t be undone.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button variant="danger" loading={m.isPending} disabled={!reason.trim()} onClick={() => m.mutate({ reason: reason.trim() })}>
            {approving ? 'Approve & cancel job' : 'Cancel job'}
          </Button>
        </>
      }
    >
      <Field label="Reason for cancelling" required error={fieldError(m.error, 'reason') ?? fieldError(m.error, 'status')}>
        <Textarea autoFocus rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer has sold the unit" />
      </Field>
    </Modal>
  );
}


/** Keeps the job open: it goes back to Pending and the technician sees why. */
export function RejectCancelDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const [note, setNote] = useState('');
  const drop = useDropApproval();
  const m = useApiMutation((body: object) => api.post(`/jobs/${job.id}/cancel/reject`, body), { toastValidation: false, invalidate: [['job', String(job.id)], ['jobs'], ['approvals']], onSuccess: () => { drop(job.id); onClose(); } });
  return (
    <Modal
      open
      onClose={onClose}
      title="Reject the cancellation?"
      description="The job goes back to Pending and the technician is told why."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button loading={m.isPending} disabled={!note.trim()} onClick={() => m.mutate({ note: note.trim() })}>
            Reject cancellation
          </Button>
        </>
      }
    >
      <Field label="Why does the job stay open?" required error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Textarea autoFocus rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Customer still wants the repair" />
      </Field>
    </Modal>
  );
}

/** The job stays pending with its technician; they're told why they can't go back yet. */
export function RejectResumeDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const [note, setNote] = useState('');
  const drop = useDropApproval();
  const m = useApiMutation((body: object) => api.post(`/jobs/${job.id}/resume/reject`, body), { toastValidation: false, invalidate: [['job', String(job.id)], ['jobs'], ['approvals']], onSuccess: () => { drop(job.id); onClose(); } });
  return (
    <Modal
      open
      onClose={onClose}
      title="Not ready to resume?"
      description="The job stays pending with the same technician, and they’re told why."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button loading={m.isPending} disabled={!note.trim()} onClick={() => m.mutate({ note: note.trim() })}>
            Tell the technician
          </Button>
        </>
      }
    >
      <Field label="Why not yet?" required error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Textarea autoFocus rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The part arrives on Monday" />
      </Field>
    </Modal>
  );
}

export function FollowUpDialog({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const techOptions = useTechOptions();
  const [form, setForm] = useState({ scheduled_at: '', complaint_details: '', assigned_technician_id: String(job.assigned_technician_id ?? '') });
  const m = useApiMutation((body: object) => api.post<Envelope<Job>>(`/jobs/${job.id}/follow-up`, body), {
    invalidate: [['job', String(job.id)], ['jobs']],
    onSuccess: (r) => {
      onClose();
      window.location.assign(`/jobs/${r.data.id}`);
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create follow-up call"
      description="A reminder / 2nd service call linked to this job."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={m.isPending}
            disabled={!!form.assigned_technician_id && !form.scheduled_at}
            onClick={() => m.mutate({ ...form, scheduled_at: fromLocalInput(form.scheduled_at), assigned_technician_id: form.assigned_technician_id ? Number(form.assigned_technician_id) : null })}
          >
            Create follow-up
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Visit date & time" required={!!form.assigned_technician_id} hint={form.assigned_technician_id ? 'Needed to assign the technician now.' : undefined} error={fieldError(m.error, 'scheduled_at')}>
          <Input type="datetime-local" value={form.scheduled_at} onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })} />
        </Field>
        <Field label="Technician" error={fieldError(m.error, 'assigned_technician_id')}>
          <Combobox value={form.assigned_technician_id} onChange={(v) => setForm({ ...form, assigned_technician_id: v })} options={techOptions} placeholder="Assign later" aria-label="Technician" searchable />
        </Field>
        <Field label="Notes">
          <Textarea rows={3} value={form.complaint_details} onChange={(e) => setForm({ ...form, complaint_details: e.target.value })} placeholder="e.g. Periodic service due / check gas pressure" />
        </Field>
      </div>
    </Modal>
  );
}
