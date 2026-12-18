import { Badge } from '@/components/ui';
import type { EmployeeStage } from '@/lib/types';

export const WEEKDAYS = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [7, 'Sun'],
] as const;

export const STAGE: Record<EmployeeStage, { label: string; tone: 'blue' | 'green' | 'amber' | 'slate' }> = {
  onboarding: { label: 'Onboarding', tone: 'blue' },
  active: { label: 'Active', tone: 'green' },
  notice: { label: 'On notice', tone: 'amber' },
  exited: { label: 'Left', tone: 'slate' },
};

export const EMPLOYMENT: Record<string, string> = { full_time: 'Full time', part_time: 'Part time', contract: 'Contract', trainee: 'Trainee' };

export const EXIT_TYPES: Record<string, string> = { resigned: 'Resigned', terminated: 'Terminated', contract_ended: 'Contract ended', absconded: 'Stopped coming', other: 'Other' };

export function StageBadge({ stage }: { stage: EmployeeStage }) {
  return <Badge tone={STAGE[stage].tone}>{STAGE[stage].label}</Badge>;
}

/** Digits and one dot, for amounts typed in rupees. */
export const decimal = (v: string) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
