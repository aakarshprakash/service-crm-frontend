import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';

/** Job decisions waiting for the office (GET /approvals), in the order the page shows them. */
export const APPROVAL_KINDS = ['cancel', 'resume', 'blocked'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

/** The ability that decides each kind; the server sends only the kinds this person decides. */
export const APPROVAL_ABILITY: Record<ApprovalKind, string> = {
  cancel: 'jobs.approve_cancel',
  resume: 'jobs.approve_resume',
  blocked: 'jobs.approve_resume',
};

export interface ApprovalItem {
  id: number;
  /** The job's number. */
  ref: string | null;
  /** The customer. */
  title: string | null;
  city?: string | null;
  /** The technician waiting for the decision. */
  person: string | null;
  status?: string;
  note: string | null;
  amount: number | null;
  /** When it started waiting for the office. */
  since: string | null;
}

export interface ApprovalKindData {
  count: number;
  oldest: string | null;
  items: ApprovalItem[];
}

export interface Approvals {
  total: number;
  oldest: string | null;
  kinds: Partial<Record<ApprovalKind, ApprovalKindData>>;
}

/** Just the number (GET /approvals/summary): one small query on the server, for what is on screen all day. */
export interface ApprovalSummary {
  total: number;
  oldest: string | null;
  /** Settings → Preferences → Jobs: whether the sidebar item may glow red. */
  alert: boolean;
}

/** Covers the list and the summary: invalidate this after a decision. */
export const APPROVALS_KEY = ['approvals'];
const LIST_KEY = [...APPROVALS_KEY, 'list'];
const SUMMARY_KEY = [...APPROVALS_KEY, 'summary'];

/** True for anyone who decides at least one kind. */
export function useDecidesSomething(): boolean {
  const { can } = useAuth();
  return Object.values(APPROVAL_ABILITY).some((a) => can(a));
}

/** The full list, for the Approvals page only. Refreshed every minute while the page is open and in view. */
export function useApprovals() {
  return useQuery({
    queryKey: LIST_KEY,
    queryFn: () => api.get<Envelope<Approvals>>('/approvals').then((r) => r.data),
    enabled: useDecidesSomething(),
    refetchInterval: 60_000,
  });
}

/** The count, for the sidebar and the dashboard (one shared request a minute, none while the tab is in the background). */
export function useApprovalSummary(enabled = true) {
  const decides = useDecidesSomething();
  return useQuery({
    queryKey: SUMMARY_KEY,
    queryFn: () => api.get<Envelope<ApprovalSummary>>('/approvals/summary').then((r) => r.data),
    enabled: enabled && decides,
    staleTime: 55_000,
    refetchInterval: 60_000,
  });
}

/**
 * Takes a decided job out of the cached queue at once (page rows, sidebar count, dashboard card), so it doesn't
 * linger until the refetch the caller's invalidation starts comes back.
 */
export function dropApproval(qc: QueryClient, jobId: number) {
  const data = qc.getQueryData<Approvals>(LIST_KEY);
  if (data?.kinds && Object.values(data.kinds).some((k) => k?.items.some((i) => i.id === jobId))) {
    const kinds: Approvals['kinds'] = {};
    let total = 0;
    for (const [k, v] of Object.entries(data.kinds) as [ApprovalKind, ApprovalKindData][]) {
      const items = v.items.filter((i) => i.id !== jobId);
      const count = v.count - (v.items.length - items.length);
      kinds[k] = { ...v, items, count, oldest: items[0]?.since ?? null };
      total += count;
    }
    const oldest = Object.values(kinds).map((v) => v?.oldest).filter((s): s is string => !!s).sort()[0] ?? null;
    qc.setQueryData<Approvals>(LIST_KEY, { total, oldest, kinds });
    qc.setQueryData<ApprovalSummary>(SUMMARY_KEY, (s) => s && { ...s, total, oldest });
  }
}

/** dropApproval bound to the query client, for a mutation's onSuccess. */
export function useDropApproval(): (jobId: number) => void {
  const qc = useQueryClient();
  return (jobId) => dropApproval(qc, jobId);
}

/** Waited longer than a day: shown in red and named in the morning reminder. */
export function isOld(since: string | null): boolean {
  return !!since && Date.now() - new Date(since).getTime() > 86_400_000;
}
