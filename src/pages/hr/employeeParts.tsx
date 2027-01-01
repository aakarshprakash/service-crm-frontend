import { Badge } from '@/components/ui';
import { cn } from '@/lib/utils';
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

/** Working days in a few words, from the days off: [7] → "Mon–Sat", [6, 7] → "Mon–Fri", [3, 7] → "Mon, Tue, Thu, Fri, Sat". */
export function workingDaysLabel(offs: readonly number[] | null | undefined): string {
  const working = WEEKDAYS.filter(([w]) => !(offs ?? [7]).includes(w));
  if (working.length === 7) return 'Every day';
  if (!working.length) return 'No working days';
  const unbroken = working.every(([w], i) => i === 0 || w === working[i - 1]![0] + 1);
  return unbroken && working.length > 2 ? `${working[0]![1]}–${working[working.length - 1]![1]}` : working.map(([, l]) => l).join(', ');
}

/** Tap the days people work; the others are their weekly off. Gives back the days off. */
export function WorkingDaysPicker({ offs, onChange }: { offs: readonly number[]; onChange: (offs: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Working days">
      {WEEKDAYS.map(([w, l]) => {
        const works = !offs.includes(w);
        return (
          <button
            key={w}
            type="button"
            aria-pressed={works}
            onClick={() => onChange(works ? [...offs, w].sort((a, b) => a - b) : offs.filter((x) => x !== w))}
            className={cn('w-12 rounded-md border py-1.5 text-xs', works ? 'border-brand-600 bg-brand-600 font-medium text-white' : 'border-slate-300 bg-white text-slate-500 line-through')}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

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
