import type { Job, JobPart } from '@/lib/types';

const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();

/**
 * Parts ordered for the job that have arrived and are on no bill yet: a new office bill asks whether to add each one. Left out are
 * parts already on a visit (its own bill has them) or on another invoice of the job, so nothing is charged twice.
 */
export function arrivedParts(job: Pick<Job, 'parts' | 'visits' | 'invoices'>): JobPart[] {
  const used = new Set<number>();
  const names = new Set<string>();
  for (const v of job.visits ?? []) {
    for (const c of v.charges ?? []) {
      if (c.type !== 'part') continue;
      if (c.job_part_id) used.add(c.job_part_id);
      names.add(norm(c.description));
    }
    for (const u of v.inventory_usage ?? []) names.add(norm(u.item?.name));
  }
  for (const inv of job.invoices ?? []) {
    for (const i of inv.items ?? []) {
      if (i.type !== 'part') continue;
      names.add(norm(i.description));
      // A part picked from stock is billed as "Name (CODE)".
      names.add(norm(i.description.replace(/\s*\([^()]*\)\s*$/, '')));
    }
  }
  return (job.parts ?? []).filter((p) => (p.status === 'received' || p.status === 'partly_received') && !used.has(p.id) && !names.has(norm(p.part_name)));
}
