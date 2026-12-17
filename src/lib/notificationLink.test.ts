import { describe, expect, it } from 'vitest';
import { notificationPath } from './notificationLink';

const admin = { role: 'admin', can: () => true };
const tech = { role: 'technician', can: () => false };
const note = (type: string, data: Record<string, unknown> | null = null) => ({ type, data });

describe('notificationPath', () => {
  it('opens the claim, hand-over or job the notification is about', () => {
    expect(notificationPath(note('expense_claim', { expense_claim_id: 96 }), admin)).toBe('/accounts/expense-claims?status=all&claim=96');
    expect(notificationPath(note('cash_close_submitted', { cash_close_id: 5 }), admin)).toBe('/accounts/cash-close/5');
    expect(notificationPath(note('job_status', { job_id: 99, status: 'completed' }), admin)).toBe('/jobs/99');
    expect(notificationPath(note('job_assigned', { job_id: 99 }), tech)).toBe('/tech/jobs/99');
  });

  it('sends a technician to a page they can open', () => {
    expect(notificationPath(note('expense_claim_decided', { expense_claim_id: 99 }), tech)).toBe('/tech/cash');
    expect(notificationPath(note('job_unassigned', { job_id: 99 }), tech)).toBe('/tech/jobs');
    expect(notificationPath(note('parts_allocated', { item_id: 3 }), tech)).toBe('/tech/parts');
    expect(notificationPath(note('auto_punch_out'), tech)).toBe('/tech/me');
    expect(notificationPath(note('wallet_updated', { wallet_entry_id: 4 }), tech)).toBe('/tech/cash');
  });

  it('stays put when there is nowhere to go', () => {
    expect(notificationPath(note('test', { test: 1 }), admin)).toBeNull();
    expect(notificationPath(note('expense_claim_decided', { expense_claim_id: 99 }), { role: 'coordinator', can: () => false })).toBeNull();
  });
});
