import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';

/** What waits for the office to decide (GET /approvals), in the order the page shows it. */
export const APPROVAL_KINDS = ['cancel', 'resume', 'blocked', 'claims', 'cash', 'leave'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

/** The ability that decides each kind; the server sends only the kinds this person decides. */
export const APPROVAL_ABILITY: Record<ApprovalKind, string> = {
  cancel: 'jobs.approve_cancel',
  resume: 'jobs.approve_resume',
  blocked: 'jobs.approve_resume',
  claims: 'expenses.manage',
  cash: 'cash.verify',
  leave: 'leave.approve',
};

export interface ApprovalItem {
  id: number;
  /** Job number, claim's job, handover day or leave dates. */
  ref: string | null;
  /** Customer, expense category, "Cash handover" or leave type. */
  title: string | null;
  city?: string | null;
  /** Who is waiting: the technician or the staff member. */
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

export const APPROVALS_KEY = ['approvals'];

/** True for anyone who decides at least one kind. */
export function useDecidesSomething(): boolean {
  const { can } = useAuth();
  return Object.values(APPROVAL_ABILITY).some((a) => can(a));
}

/** Refreshed every minute, so the sidebar count follows decisions made elsewhere. */
export function useApprovals(enabled = true) {
  const decides = useDecidesSomething();
  return useQuery({
    queryKey: APPROVALS_KEY,
    queryFn: () => api.get<Envelope<Approvals>>('/approvals').then((r) => r.data),
    enabled: enabled && decides,
    refetchInterval: 60_000,
  });
}

/** Waited longer than a day: shown in red and named in the morning reminder. */
export function isOld(since: string | null): boolean {
  return !!since && Date.now() - new Date(since).getTime() > 86_400_000;
}
