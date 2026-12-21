import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MapPin, Package, PenLine, Plus, Wrench } from "lucide-react";
import { UpiQrDialog } from "@/components/upi";
import { api, ApiError, type Envelope, type Paginated } from "@/lib/api";
import { useAuth } from "@/auth/AuthProvider";
import { useLookups } from "@/lib/hooks";
import { calendarDay, money, toMajor, toMinor, today } from "@/lib/format";
import { INDIAN_STATES } from "@/lib/india";
import type { Customer, InventoryItem, Invoice, Job } from "@/lib/types";
import {
  Avatar,
  Button,
  Card,
  Field,
  Input,
  PageHeader,
  SearchInput,
  Select,
  Textarea,
  toast,
} from "@/components/ui";
import { Hint } from "@/components/tutorial";
import { billedVisit } from "./paymentDefaults";
import { arrivedParts } from "./arrivedParts";
import { lineTaxes } from "@/pages/estimates/estimateParts";
import {
  BillLines,
  PartPicker,
  lineTotal,
  newLineKey,
  type BillLine,
} from "./walkin/BillLines";
import { Choice, Payment, Summary, type Figures } from "./walkin/BillSide";

/** A new customer typed on the bill: name and phone, the rest optional (as on the customer form). */
const blankCustomer = { name: "", phone: "", address: "", city: "", pincode: "", state: "", gstin: "" };
type CustomerDraft = typeof blankCustomer;

/** What the company charges to inspect a job that goes no further for now. Editable on the bill. */
const SITE_VISIT_CHARGE = "300";

const blankService = (): BillLine => ({
  key: newLineKey(),
  type: "service",
  item: null,
  description: "",
  hsn: "",
  quantity: "1",
  unit_price: "",
  gst_rate: null,
});

/**
 * The parts that arrived for the job, as lines to edit. The price is left to fill in: what the order cost the company
 * is not what the customer pays. A part under warranty starts at 0.
 */
const arrivedLines = (job: Job): BillLine[] =>
  arrivedParts(job).map((p) => ({
    ...blankService(),
    type: "part",
    description: p.part_name,
    quantity: String(Number(p.quantity_received) || Number(p.quantity_needed) || 1),
    unit_price: p.coverage === "warranty" ? "0" : "",
  }));

/**
 * An existing bill's lines as the form edits them: its own items, or (a job billed from the technician's
 * visits) each visit's service charge, the parts used as typed parts (their stock was already used on the
 * visit), and any spare charge beyond them. A negative spare adjustment becomes extra discount.
 */
function linesOf(invoice: Invoice): { lines: BillLine[]; discount: number } {
  if (invoice.items?.length) {
    return {
      discount: invoice.discount_amount,
      lines: invoice.items.map((it) => ({
        key: newLineKey(),
        type: it.type,
        item: it.item_id && it.item ? ({ ...it.item, gst_rate: it.item.gst_rate ?? null } as unknown as InventoryItem) : null,
        description: it.item_id ? "" : it.description,
        hsn: it.hsn_code ?? it.item?.hsn_code ?? "",
        quantity: String(Number(it.quantity)),
        unit_price: toMajor(it.unit_price) || "0",
        gst_rate: it.gst_rate == null ? null : Number(it.gst_rate),
      })),
    };
  }
  let discount = invoice.discount_amount;
  const lines: BillLine[] = [];
  for (const v of invoice.job?.visits ?? []) {
    const heads = (v.charges ?? []).filter((c) => c.type === "service");
    if (heads.length) {
      for (const c of heads) lines.push({ ...blankService(), description: c.description, quantity: String(Number(c.quantity)), unit_price: toMajor(c.unit_price) || "0" });
    } else if (v.labour_charge) {
      lines.push({ ...blankService(), description: `Service charge${v.action_taken ? ` – ${v.action_taken.name}` : ""}`, unit_price: toMajor(v.labour_charge) });
    }
    let used = 0;
    for (const u of v.inventory_usage ?? []) {
      used += u.total_price;
      lines.push({
        ...blankService(),
        type: "part",
        description: `${u.item?.name ?? "Spare part"}${u.item?.code ? ` (${u.item.code})` : ""}`,
        hsn: u.item?.hsn_code ?? "",
        quantity: String(Number(u.quantity)),
        unit_price: toMajor(u.unit_price) || "0",
      });
    }
    for (const c of v.charges ?? []) {
      if (c.type !== "part") continue;
      used += c.total_price;
      lines.push({ ...blankService(), type: "part", description: c.description, quantity: String(Number(c.quantity)), unit_price: toMajor(c.unit_price) || "0" });
    }
    const adjustment = v.spare_charge - used;
    if (adjustment > 0) lines.push({ ...blankService(), type: "part", description: "Spare charge adjustment", unit_price: toMajor(adjustment) });
    else if (adjustment < 0) discount -= adjustment;
  }
  return { lines, discount };
}

/**
 * Counter bill for a walk-in customer: services and/or parts sold from branch stock, paid at the counter.
 * With a job: the same screen bills that job (the technician closed it without charges) for the job's customer.
 * With `prebill`: the job's invoice before the visit, unpaid; the technician's bill starts with it (`invoice`: the one to change).
 * With an invoice: edits that bill (date, lines, discount, note) while Settings → Edit invoices is on.
 */
export default function WalkInBill({ job, invoice, prebill = false, onDone }: { job?: Job; invoice?: Invoice; prebill?: boolean; onDone?: () => void } = {}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: lookups } = useLookups();
  const billing = lookups?.billing;
  const editing = !!invoice && !prebill;
  const [start] = useState(() => (invoice ? linesOf(invoice) : null));

  const [customer, setCustomer] = useState<Customer | null>(invoice?.customer ?? job?.customer ?? null);
  const [newCustomer, setNewCustomer] = useState(blankCustomer);
  const [branchChoice, setBranchChoice] = useState(invoice?.branch?.id ? String(invoice.branch.id) : "");
  const branches = lookups?.branches ?? [];
  // A new bill's branch is chosen by whoever makes it. A company with one branch isn't asked.
  const ownBranch = job?.branch_id ?? user?.branch_id;
  const branchId = branchChoice || (branches.length > 1 || !ownBranch ? "" : String(ownBranch));
  // A new bill for a job asks about each part that arrived for it. Nothing goes on the bill until they say yes.
  const [arrived] = useState(() => (job && !invoice ? arrivedLines(job) : []));
  const [declined, setDeclined] = useState<number[]>([]);
  const [lines, setLines] = useState<BillLine[]>(() => (start?.lines.length ? start.lines : [blankService()]));
  // An added part that is removed from the bill again is asked about again.
  const toAsk = arrived.filter((a) => !declined.includes(a.key) && !lines.some((l) => l.key === a.key));
  const [picking, setPicking] = useState(false);
  const [discount, setDiscount] = useState(start?.discount ? toMajor(start.discount) : "");
  const [notes, setNotes] = useState(invoice?.notes ?? "");
  // A job's bill is dated the day its visit was closed, whatever the result; a counter bill, today.
  const visitClosed = billedVisit(job?.visits)?.end_time;
  const [invoiceDate, setInvoiceDate] = useState(() => (invoice ? calendarDay(invoice.generated_at) : visitClosed ? calendarDay(visitClosed) : today()));
  const [paidOn, setPaidOn] = useState<string | null>(null); // null = follow the bill (see receivedOn)
  // Null: not chosen yet. A new bill can't be saved until it is. An edited bill keeps its own type ("Change GST" on the bill changes it).
  const [gstChoice, setGstChoice] = useState<boolean | null>(invoice ? !!invoice.is_gst : null);
  const [inclusiveChoice, setInclusiveChoice] = useState<boolean | null>(invoice ? invoice.prices_include_gst !== false : null);
  // The technician made the bill and took the money but forgot to record it: the bill goes in under their name.
  const technician = job?.technician ?? null;
  const [forTechnician, setForTechnician] = useState(!!technician);
  // A job's bill is usually made after the visit, when nobody has paid the office yet; one the technician made, they were paid.
  // How they paid the technician is always chosen: starting on cash recorded UPI payments as cash.
  const [method, setMethod] = useState(job ? (technician ? "" : "credit") : "cash");
  const [paid, setPaid] = useState<string | null>(null); // null = follow the bill total
  const [reference, setReference] = useState("");
  const [showUpi, setShowUpi] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  // Money the technician took, or paid at the counter, is from the day of the bill; the office takes a job's money today.
  const receivedOn = paidOn ?? (job && !(technician && forTechnician) ? today() : invoiceDate);
  const gstRegistered = !!billing?.gst_registered;
  const isGst = gstChoice === true;
  const inclusive = inclusiveChoice === true;
  // Until GST exclusive or inclusive is chosen the prices count as typed.
  const mode =
    !gstRegistered || !isGst || inclusiveChoice === null ? "none" : inclusive ? "inclusive" : "exclusive";

  // Each line's GST rate: its own if chosen, else the part's rate, else Settings → GST (as the server works it out).
  const rateOf = (l: BillLine) =>
    l.gst_rate ??
    (l.type === "part"
      ? Number(l.item?.gst_rate ?? billing?.part_rate ?? 18)
      : Number(billing?.service_rate ?? 18));
  const discountMinor = toMinor(discount);
  const taxes = lineTaxes(
    lines.map((l) => ({ gross: lineTotal(l), rate: rateOf(l) })),
    discountMinor,
    { on: mode !== "none", inclusive: mode === "inclusive" },
  );
  const figures = billFigures(lines, taxes, discountMinor, rateOf);
  const total = Math.max(0, figures.total);
  const paidMinor =
    method === "credit" ? 0 : paid === null ? total : toMinor(paid);
  const balance = total - paidMinor;

  const update = (key: number, patch: Partial<BillLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: number) =>
    setLines((ls) => ls.filter((l) => l.key !== key));
  const addService = () => setLines((ls) => [...ls, blankService()]);
  const addArrived = (part: BillLine) =>
    setLines((ls) => [...ls.filter((l) => l.item || l.description || l.unit_price), part]);
  // Takes the place of the empty line the bill starts with.
  const addCharge = (description: string, unit_price: string) =>
    setLines((ls) => [...ls.filter((l) => l.item || l.description || l.unit_price), { ...blankService(), description, unit_price }]);
  const addSiteVisit = () => addCharge("Site visit charge", SITE_VISIT_CHARGE);
  const heads = lookups?.bill_heads ?? [];
  // A part not kept in stock: typed in by name and price, like an estimate line.
  const addTypedPart = (name: string) => {
    setLines((ls) => [...ls, { ...blankService(), type: "part", description: name }]);
    setPicking(false);
  };
  const addPart = (item: InventoryItem) => {
    setLines((ls) => [
      ...ls,
      {
        key: newLineKey(),
        type: "part",
        item,
        description: "",
        hsn: item.hsn_code ?? "",
        quantity: "1",
        unit_price: toMajor(item.unit_price) || "0",
        gst_rate: null,
      },
    ]);
    setPicking(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string[]> = {};
    if (gstRegistered && gstChoice === null) missing.is_gst = ["Choose Non-GST bill or GST bill."];
    else if (gstRegistered && isGst && inclusiveChoice === null) missing.prices_include_gst = ["Choose GST exclusive or GST inclusive."];
    if (branches.length > 1 && !branchId) missing.branch_id = ["Choose the branch."];
    if (Object.keys(missing).length) {
      setError(new ApiError(422, Object.values(missing)[0][0], missing));
      toast.error(Object.values(missing).flat().join(" "));
      // The button is at the bottom of the form, these choices at the top.
      settingsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const items = lines.map((l) => ({
        type: l.type,
        item_id: l.item?.id ?? null,
        description: l.description.trim() || null,
        hsn_code: l.type === "part" ? l.hsn || null : null,
        quantity: parseFloat(l.quantity) || 0,
        unit_price: l.unit_price === "" ? null : toMinor(l.unit_price),
        gst_rate: mode !== "none" ? l.gst_rate : null,
      }));
      if (prebill && job) {
        const body = { branch_id: branchId ? Number(branchId) : null, items, discount: discountMinor || null, notes: notes.trim() || null, is_gst: gstRegistered ? isGst : null, prices_include_gst: mode !== "none" ? inclusive : null };
        const url = `/jobs/${job.id}/pre-invoice`;
        const res = await (invoice ? api.patch<Envelope<Invoice> & { message?: string }>(url, body) : api.post<Envelope<Invoice> & { message?: string }>(url, body));
        toast.success(res.message ?? "Invoice saved.");
        onDone?.();
        return;
      }
      if (invoice) {
        const res = await api.put<Envelope<Invoice> & { message?: string }>(`/invoices/${invoice.id}`, {
          invoice_date: invoiceDate,
          branch_id: branchId ? Number(branchId) : null,
          items,
          discount: discountMinor || null,
          notes: notes.trim() || null,
        });
        await queryClient.invalidateQueries({ queryKey: ["invoice", String(invoice.id)] });
        queryClient.invalidateQueries({ queryKey: ["invoices"] });
        queryClient.invalidateQueries({ queryKey: ["books"] });
        toast.success(res.message ?? "Invoice updated.");
        navigate(`/invoices/${invoice.id}`);
        return;
      }
      const res = await api.post<Envelope<Invoice> & { message?: string }>(
        job ? `/jobs/${job.id}/invoice` : "/walk-in-bills",
        {
          ...(job && { for_technician: !!technician && forTechnician }),
          ...(!job && {
            customer_id: customer?.id ?? null,
            customer: customer
              ? null
              : Object.fromEntries(
                  Object.entries(newCustomer).map(([k, v]) => [k, v.trim() || null]),
                ),
          }),
          branch_id: branchId ? Number(branchId) : null,
          invoice_date: invoiceDate,
          paid_on: method !== "credit" && paidMinor > 0 ? receivedOn : null,
          items,
          discount: discountMinor || null,
          notes: notes.trim() || null,
          is_gst: gstRegistered ? isGst : null,
          prices_include_gst: mode !== "none" ? inclusive : null,
          payment_method: method,
          amount_paid: method === "credit" ? null : paidMinor,
          reference_no: reference.trim() || null,
        },
      );
      toast.success(res.message ?? "Bill created.");
      if (onDone) onDone();
      else navigate(`/invoices/${res.data.id}`);
    } catch (err) {
      const apiErr =
        err instanceof ApiError
          ? err
          : new ApiError(0, "Something went wrong.");
      setError(apiErr);
      const shown = [
        ...Object.keys(blankCustomer).map((k) => `customer.${k}`),
        "reference_no",
        "discount",
        "branch_id",
        "amount_paid",
        "invoice_date",
        "paid_on",
        "for_technician",
      ];
      if (
        !Object.keys(apiErr.errors).some(
          (k) => shown.includes(k) || k.startsWith("items."),
        )
      )
        toast.error(apiErr.message);
    } finally {
      setSaving(false);
    }
  };

  const f = (n: string) => error?.field(n);
  const lineError = (i: number) =>
    ["description", "hsn_code", "item_id", "quantity", "unit_price", "gst_rate"]
      .map((k) => f(`items.${i}.${k}`))
      .find(Boolean);
  const jobBranch = job && branches.find((b) => b.id === job.branch_id)?.name;

  return (
    <form onSubmit={submit}>
      {editing && invoice ? (
        <PageHeader
          back={
            <Link
              to={`/invoices/${invoice.id}`}
              className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"
            >
              <ArrowLeft className="h-4 w-4" /> {invoice.invoice_number}
            </Link>
          }
          title={`Edit invoice ${invoice.invoice_number}`}
          description={
            invoice.items?.length || !invoice.job_id
              ? "Change the date, the lines, the discount or the note. The number stays the same. Parts from stock go back and are taken out again as edited."
              : "This bill was made from the technician’s visits. Once saved it becomes the office’s bill with these lines: charges on a later visit go on a new invoice."
          }
        />
      ) : !job && (
        <PageHeader
          back={
            <Link
              to="/invoices?source=walk_in"
              className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"
            >
              <ArrowLeft className="h-4 w-4" /> Invoices
            </Link>
          }
          title="New invoice"
          description="Bill a customer at the counter for a repair or parts sold. Parts are taken out of the branch’s stock."
        />
      )}

      {/* Laid out like the bill it makes: who it is for, the lines across the page, then the totals and payment. */}
      <div className="space-y-6">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <CustomerCard
            customer={customer}
            onCustomer={job || editing ? undefined : setCustomer}
            draft={newCustomer}
            onDraft={setNewCustomer}
            errorOf={f}
          />
          <Card title="Bill settings">
            <div ref={settingsRef} className="space-y-4">
              {!prebill && <Field
                label="Invoice date"
                required
                error={f("invoice_date")}
                hint={
                  editing
                    ? "Reports and the books show the bill on this day. A GST bill moved to another month changes that month’s GST figures."
                    : visitClosed && invoiceDate === calendarDay(visitClosed)
                      ? "The day the visit was closed. Change it if needed."
                      : "Reports show the bill on this day."
                }
              >
                <Input type="date" value={invoiceDate} max={today()} onChange={(e) => setInvoiceDate(e.target.value)} />
              </Field>}
              {editing && gstRegistered && (
                <p className="text-sm text-slate-600">
                  {!isGst ? "Non-GST bill" : inclusive ? "GST bill, GST included in the prices" : "GST bill, GST added on top"}. Use “Change GST” on the invoice to change it.
                </p>
              )}
              {gstRegistered && !editing && (
                <Field
                  label="Tax"
                  required
                  error={f("is_gst") ?? f("prices_include_gst")}
                  hint={gstChoice === null ? "Choose one." : isGst && inclusiveChoice === null ? "Is GST added on top of the prices, or already in them?" : taxHint(mode)}
                >
                  <Choice<boolean>
                    label="Bill type"
                    value={gstChoice}
                    onChange={(v) => { setGstChoice(v); setError(null); }}
                    options={[
                      [false, "Non-GST bill"],
                      [true, "GST bill"],
                    ]}
                  />
                  {isGst && (
                    <div className="mt-2">
                      <Choice<boolean>
                        label="How GST is counted"
                        value={inclusiveChoice}
                        onChange={(v) => { setInclusiveChoice(v); setError(null); }}
                        options={[
                          [false, "GST exclusive"],
                          [true, "GST inclusive"],
                        ]}
                      />
                    </div>
                  )}
                </Field>
              )}
              {branches.length > 1 && (
                <Field
                  label="Branch"
                  required
                  error={f("branch_id")}
                  hint={`Parts are taken from this branch’s stock.${jobBranch ? ` This job is at ${jobBranch}.` : ""}`}
                >
                  <Select
                    value={branchId}
                    onChange={(e) => { setBranchChoice(e.target.value); setError(null); }}
                  >
                    <option value="">Choose the branch</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </Card>
        </div>

        <Card
          title="Items"
          padded={false}
          actions={
            <>
              {heads.length > 0 && (
                <Select aria-label="Add a bill head" value="" className="h-8 w-44 py-0 text-sm" onChange={(e) => { const h = heads.find((x) => String(x.id) === e.target.value); if (h) addCharge(h.name, toMajor(h.amount) || "0"); }}>
                  <option value="">Add a bill head…</option>
                  {heads.map((h) => <option key={h.id} value={h.id}>{h.name} · {money(h.amount)}</option>)}
                </Select>
              )}
              {job && !heads.length && (
                <Hint text="For a visit that was only an inspection, on a job that is open, pending or waiting for a part. The amount can be changed.">
                  <Button size="sm" variant="secondary" icon={<MapPin className="h-4 w-4" />} onClick={addSiteVisit}>
                    Site visit charge
                  </Button>
                </Hint>
              )}
              <Button
                size="sm"
                variant="secondary"
                icon={<Wrench className="h-4 w-4" />}
                onClick={addService}
              >
                Add service
              </Button>
              {/* Typing comes first, as on an estimate; picking from stock is the second way in. */}
              <Button
                size="sm"
                variant="secondary"
                icon={<PenLine className="h-4 w-4" />}
                onClick={() => addTypedPart("")}
              >
                Add part
              </Button>
              <Hint text="Search your spare parts and add one to the bill. When the bill is saved, the quantity is taken out of the selected branch’s stock.">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Package className="h-4 w-4" />}
                  onClick={() => setPicking(true)}
                >
                  From stock
                </Button>
              </Hint>
            </>
          }
        >
          {(f("items") || f("quantity")) && (
            <p className="px-5 pt-3 text-xs text-red-600">
              {f("items") ?? f("quantity")}
            </p>
          )}
          {toAsk.length > 0 && (
            <div className="border-b border-slate-100 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
              <p className="font-medium">
                {toAsk.length === 1 ? "A part has arrived for this job. Add it to this invoice?" : `${toAsk.length} parts have arrived for this job. Add them to this invoice?`}
              </p>
              <ul className="mt-2 space-y-2">
                {toAsk.map((p) => (
                  <li key={p.key} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 break-words">{p.description} × {p.quantity}</span>
                    <Button size="sm" icon={<Plus className="h-4 w-4" />} aria-label={`Add ${p.description} to the invoice`} onClick={() => addArrived(p)}>
                      Add to invoice
                    </Button>
                    <Button size="sm" variant="secondary" aria-label={`Don’t add ${p.description}`} onClick={() => setDeclined((d) => [...d, p.key])}>
                      No
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {picking && (
            <PartPicker
              branchId={branchId}
              onPick={addPart}
              onType={addTypedPart}
              onClose={() => setPicking(false)}
            />
          )}
          {lines.length ? (
            <BillLines
              lines={lines}
              isGst={mode !== "none"}
              inclusive={mode === "inclusive"}
              rateOf={rateOf}
              sac={billing?.service_sac ?? ""}
              taxes={taxes}
              discounted={discountMinor > 0}
              errorOf={lineError}
              onChange={update}
              onRemove={remove}
            />
          ) : (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                Nothing on the bill yet
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Add the service you did, or a part sold from stock.
              </p>
            </div>
          )}
        </Card>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <Card title="Note on the bill" className="self-start">
            <Textarea
              rows={3}
              value={notes}
              maxLength={500}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional, e.g. warranty or what was agreed. Printed on the bill."
            />
          </Card>
          <Summary
            figures={figures}
            mode={mode}
            discount={discount}
            onDiscount={setDiscount}
            discountError={f("discount")}
          />
        </div>

        {job && technician && !prebill && (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-card">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              checked={forTechnician}
              onChange={(e) => setForTechnician(e.target.checked)}
            />
            <span className="text-sm">
              <span className="font-medium text-slate-900">Made by {technician.name}</span>
              <span className="mt-0.5 block text-slate-500">
                For a bill the technician forgot to make in the app. The invoice shows them as its maker, and money received here counts as cash they collected:
                they hand it over at their next cash close. Untick when the office made the bill or took the money itself.
              </span>
              {f("for_technician") && <span className="mt-1 block text-xs text-red-600">{f("for_technician")}</span>}
            </span>
          </label>
        )}

        {prebill ? (
          <section aria-label="Save" className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl text-sm text-slate-600">
              The invoice is unpaid. The technician’s bill starts with these lines, and they collect the payment at the visit. Stock parts are taken out when the visit starts.
            </p>
            <Button type="submit" loading={saving} disabled={!lines.length}>
              {invoice ? "Save changes" : "Make invoice"} · {money(total)}
            </Button>
          </section>
        ) : invoice ? (
          <section aria-label="Save" className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              {invoice.paid_amount > 0 ? (
                <>
                  Paid so far <strong className="tabular-nums">{money(invoice.paid_amount)}</strong>; still due after saving{" "}
                  <strong className="tabular-nums">{money(Math.max(0, total - invoice.paid_amount))}</strong>.
                  {total < invoice.paid_amount && <span className="block text-red-700">The total can’t go below what has been paid.</span>}
                </>
              ) : (
                <>Nothing paid yet. Receipts aren’t changed here.</>
              )}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => navigate(`/invoices/${invoice.id}`)}>
                Cancel
              </Button>
              <Button type="submit" loading={saving} disabled={!lines.length || !invoiceDate || total < invoice.paid_amount}>
                Save changes
              </Button>
            </div>
          </section>
        ) : (
          <Payment
            method={method}
            onMethod={setMethod}
            paid={paid}
            onPaid={setPaid}
            total={total}
            balance={balance}
            reference={reference}
            onReference={setReference}
            receivedOn={receivedOn}
            onReceivedOn={setPaidOn}
            errorOf={f}
            onShowUpi={() => setShowUpi(true)}
            saving={saving}
            canSubmit={lines.length > 0 && balance >= 0 && !!method && !!invoiceDate && !!receivedOn}
          />
        )}
      </div>
      <UpiQrDialog
        open={showUpi}
        onClose={() => setShowUpi(false)}
        amount={paidMinor}
        note={job ? `Job ${job.crm_call_id}` : "Walk-in bill"}
        branchId={branchId ? Number(branchId) : user?.branch_id}
      />
    </form>
  );
}

function taxHint(mode: "none" | "exclusive" | "inclusive"): string {
  if (mode === "none")
    return "No GST is shown on this bill. The customer pays the prices as typed.";
  return mode === "inclusive"
    ? "The prices already contain GST. The bill shows the tax inside them."
    : "GST is added on top of the prices and shown on the bill.";
}

/** The bill's figures from its lines: services and parts as typed, then taxable value and GST (by rate) after the discount. */
function billFigures(
  lines: BillLine[],
  taxes: { taxable: number; tax: number }[],
  discount: number,
  rateOf: (l: BillLine) => number,
): Figures {
  const sum = (type: BillLine["type"]) =>
    lines.filter((l) => l.type === type).reduce((a, l) => a + lineTotal(l), 0);
  const byRate = new Map<number, number>();
  lines.forEach((l, i) => {
    const tax = taxes[i]?.tax ?? 0;
    if (tax) byRate.set(rateOf(l), (byRate.get(rateOf(l)) ?? 0) + tax);
  });
  const taxable = taxes.reduce((a, t) => a + t.taxable, 0);
  const tax = taxes.reduce((a, t) => a + t.tax, 0);
  return {
    services: sum("service"),
    parts: sum("part"),
    discount,
    taxable,
    tax,
    total: taxable + tax,
    byRate: [...byRate]
      .sort(([a], [b]) => a - b)
      .map(([rate, t]) => ({ rate, tax: t })),
  };
}

/** Who the bill is for: a new customer by phone and name, or one already on the books. */
function CustomerCard({
  customer,
  onCustomer,
  draft,
  onDraft,
  errorOf,
}: {
  customer: Customer | null;
  /** Left out when the customer is fixed (a job's bill). */
  onCustomer?: (c: Customer | null) => void;
  draft: CustomerDraft;
  onDraft: (d: CustomerDraft) => void;
  errorOf: (field: string) => string | undefined;
}) {
  const [existing, setExisting] = useState(false);
  const [search, setSearch] = useState("");
  const results = useQuery({
    queryKey: ["customer-search", search],
    queryFn: () =>
      api.get<Paginated<Customer>>("/customers", { search, per_page: 6 }),
    enabled: existing && search.length >= 2 && !customer,
  });

  if (customer) {
    return (
      <Card title="Customer">
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <Avatar name={customer.name} className="h-10 w-10 text-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-slate-900">
              {customer.name}
            </p>
            <p className="truncate text-sm text-slate-500">
              {[
                customer.phone,
                customer.city,
                customer.gstin && `GSTIN ${customer.gstin}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {onCustomer && (
            <Button size="sm" variant="ghost" onClick={() => onCustomer(null)}>
              Change
            </Button>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card
      title="Customer"
      actions={
        <div className="w-44 sm:w-64">
          <Choice
            label="Customer"
            value={existing}
            onChange={setExisting}
            options={[
              [false, "New"],
              [true, "Existing"],
            ]}
          />
        </div>
      }
    >
      {existing ? (
        <div className="space-y-2">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search by name or phone"
            delay={250}
          />
          {search.length >= 2 && (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {results.data?.data.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => onCustomer?.(c)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50"
                >
                  <Avatar name={c.name} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {c.name}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-500">
                    {c.phone}
                  </span>
                </button>
              ))}
              {results.data && !results.data.data.length && (
                <p className="px-3 py-4 text-center text-sm text-slate-500">
                  No customer matches “{search}”.
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone" required error={errorOf("customer.phone")}>
              <Input
                inputMode="tel"
                value={draft.phone}
                maxLength={16}
                onChange={(e) =>
                  onDraft({
                    ...draft,
                    phone: e.target.value.replace(/[^\d+]/g, ""),
                  })
                }
              />
            </Field>
            <Field label="Name" required error={errorOf("customer.name")}>
              <Input
                value={draft.name}
                maxLength={150}
                onChange={(e) => onDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <Field
              label="Address (optional)"
              className="sm:col-span-2"
              error={errorOf("customer.address")}
            >
              <Textarea
                rows={2}
                value={draft.address}
                maxLength={500}
                onChange={(e) => onDraft({ ...draft, address: e.target.value })}
              />
            </Field>
            <Field label="City (optional)" error={errorOf("customer.city")}>
              <Input
                value={draft.city}
                maxLength={100}
                onChange={(e) => onDraft({ ...draft, city: e.target.value })}
              />
            </Field>
            <Field label="PIN code (optional)" error={errorOf("customer.pincode")}>
              <Input
                inputMode="numeric"
                value={draft.pincode}
                maxLength={12}
                onChange={(e) => onDraft({ ...draft, pincode: e.target.value })}
              />
            </Field>
            <Field
              label="State (optional)"
              error={errorOf("customer.state")}
              hint="Decides CGST + SGST or IGST on the bill."
            >
              <Select
                value={draft.state}
                onChange={(e) => onDraft({ ...draft, state: e.target.value })}
              >
                <option value="">Same as company</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="GSTIN (optional)"
              error={errorOf("customer.gstin")}
              hint="Business customers only – printed on the bill."
            >
              <Input
                value={draft.gstin}
                maxLength={15}
                placeholder="e.g. 32ABCDE1234F1Z5"
                onChange={(e) =>
                  onDraft({
                    ...draft,
                    gstin: e.target.value.toUpperCase().replace(/\s/g, ""),
                  })
                }
              />
            </Field>
          </div>
          <p className="text-xs text-slate-500">
            If this phone number already belongs to a customer, the bill is
            added to that customer.
          </p>
        </div>
      )}
    </Card>
  );
}
