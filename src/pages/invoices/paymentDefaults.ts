import { calendarDay, today } from '@/lib/format';
import type { Named, Visit } from '@/lib/types';

/** The visit a job's bill is for: the latest closed one with charges, else the latest closed one, whatever its result. */
export function billedVisit(visits: Visit[] | undefined): Visit | undefined {
  const closed = (visits ?? []).filter((v) => v.end_time && v.status !== 'in_progress').sort((a, b) => b.end_time!.localeCompare(a.end_time!));
  return closed.find((v) => v.total_charge > 0) ?? closed[0];
}

type PayableInvoice = { generated_at: string; paid_amount: number; items?: unknown[]; job?: { technician?: Named | null; visits?: Visit[] } | null };

/**
 * Where the payment form starts. The first payment is normally taken at the visit, so it starts on the day the visit
 * closed (a bill made by the office: the day on the bill), under its technician. Anything the office types in after that
 * starts on today, paid at the office: technicians record what they collect later in their own app.
 */
export function paymentDefaults(invoice: PayableInvoice): { day: string; first: boolean; technician: Named | null } {
  const visit = billedVisit(invoice.job?.visits);
  const first = !invoice.paid_amount;
  const billed = calendarDay(invoice.items?.length || !visit ? invoice.generated_at : visit.end_time!);
  return { first, day: first ? billed : today(), technician: first ? visit?.technician ?? invoice.job?.technician ?? null : null };
}
