import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureFormatting } from '@/lib/format';
import type { Visit } from '@/lib/types';
import { paymentDefaults } from './paymentDefaults';

const visit = (end_time: string | null, total_charge: number, name: string, status = 'completed') => ({ end_time, total_charge, status, technician: { id: 1, name } }) as Visit;
const invoice = (over: object) => ({ generated_at: '2026-12-02T12:00:00Z', paid_amount: 0, ...over });

describe('paymentDefaults', () => {
  beforeEach(() => {
    configureFormatting({ timezone: 'Asia/Kolkata' } as never);
    vi.useFakeTimers();
    vi.setSystemTime('2026-12-17T06:00:00Z');
  });
  afterEach(() => vi.useRealTimers());

  it('starts the first payment on the day the billed visit closed, under its technician', () => {
    const visits = [visit('2026-12-01T20:00:00Z', 30000, 'Yasir', 'part_pending'), visit('2026-12-05T10:00:00Z', 0, 'Amal'), visit(null, 0, 'Amal', 'in_progress')];
    expect(paymentDefaults(invoice({ job: { visits } }))).toMatchObject({ first: true, day: '2026-12-02', technician: { name: 'Yasir' } });
  });

  it('starts later payments on today, at the office', () => {
    expect(paymentDefaults(invoice({ paid_amount: 100, job: { visits: [visit('2026-12-01T10:00:00Z', 30000, 'Yasir')] } }))).toEqual({ first: false, day: '2026-12-17', technician: null });
  });

  it('uses the day on the bill for counter bills and bills made by the office', () => {
    expect(paymentDefaults(invoice({}))).toEqual({ first: true, day: '2026-12-02', technician: null });
    expect(paymentDefaults(invoice({ items: [{}], job: { visits: [visit('2026-12-01T10:00:00Z', 0, 'Yasir')] } })).day).toBe('2026-12-02');
  });
});
