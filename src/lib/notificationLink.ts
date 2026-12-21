import type { NotificationItem } from './types';

interface Viewer {
  role?: string;
  can: (ability: string) => boolean;
}

/** The page a notification is about, or null when there is none (a test, or a page this person can't open). */
export function notificationPath(n: Pick<NotificationItem, 'type' | 'data'>, { role, can }: Viewer): string | null {
  const tech = role === 'technician';
  const id = (key: string) => n.data?.[key] as number | undefined;

  // The job was taken away from this technician, so its page no longer opens for them.
  if (tech && (n.type === 'job_reassigned' || n.type === 'job_unassigned')) return '/tech/jobs';

  const job = id('job_id');
  if (job) return tech ? `/tech/jobs/${job}` : `/jobs/${job}`;

  const claim = id('expense_claim_id');
  if (claim) {
    if (tech) return '/tech/cash';
    return can('expenses.manage') ? `/accounts/expense-claims?status=all&claim=${claim}` : null;
  }

  const close = id('cash_close_id');
  if (close) return can('cash.verify') ? `/accounts/cash-close/${close}` : null;

  switch (n.type) {
    case 'wallet_updated':
      return tech ? '/tech/cash' : null;
    case 'low_stock':
      return '/inventory?tab=stock&low_stock=1';
    case 'export_ready':
      return '/reports?exports=1';
    case 'asset_issued':
      return tech ? '/tech' : `/assets/${id('asset_id')}`;
    case 'parts_allocated':
      return tech ? '/tech/parts' : '/inventory';
    case 'visit_reminder':
      return tech ? '/tech/jobs' : '/jobs';
    case 'leave_requested':
      return '/hr/leave';
    case 'approvals_waiting':
      return '/approvals';
    case 'salary_advance_requested':
      return can('payroll.manage') ? '/hr/salary-advances' : null;
    case 'employee_exited':
      return can('users.manage') ? `/team/${id('user_id')}` : null;
    case 'salary_advance_decided':
    case 'payslip_ready':
    case 'leave_decided':
    case 'auto_punch_out':
      return tech ? '/tech/me' : '/me';
    default:
      return null;
  }
}
