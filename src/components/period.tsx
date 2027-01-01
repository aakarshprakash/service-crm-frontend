import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useLookups } from '@/lib/hooks';
import { monthStart, today } from '@/lib/format';
import { FilterBar, Input, Select } from '@/components/ui';

export type Period = { from: string; to: string; branch_id?: string };

function shiftMonth(back: number): { from: string; to: string } {
  const [y, m] = monthStart().split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 - back, 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return { from: `${d.getFullYear()}-${mm}-01`, to: `${d.getFullYear()}-${mm}-${last}` };
}

export interface BookYear { label: string; from: string; to: string; current: boolean }
export interface BookOpening { date: string; cash: number; bank: number }
export interface BookYears { start_month: number; years: BookYear[]; openings: BookOpening[] }

/** The company's financial years (newest first), the month they start in, and the opening balances of its books. */
export function useBookYears() {
  return useQuery({ queryKey: ['books', 'years'], queryFn: () => api.get<Envelope<BookYears>>('/books/years').then((r) => r.data), staleTime: 5 * 60_000 });
}

/** The dates a financial year covers; the current one runs up to today. */
const yearRange = (y: BookYear) => ({ from: y.from, to: y.current ? today() : y.to });

const PRESETS: Record<string, () => { from: string; to: string }> = {
  today: () => ({ from: today(), to: today() }),
  month: () => ({ from: monthStart(), to: today() }),
  'last-month': () => shiftMonth(1),
  quarter: () => ({ from: shiftMonth(2).from, to: today() }),
};

/** Period (and branch) kept in the URL so a filtered view can be bookmarked or shared. */
export function usePeriod(defaultPreset: keyof typeof PRESETS = 'month') {
  const [params, setParams] = useSearchParams();
  const def = PRESETS[defaultPreset]!();
  const period: Period = { from: params.get('from') || def.from, to: params.get('to') || def.to, branch_id: params.get('branch_id') || undefined };
  const set = (next: Record<string, string | undefined>) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    setParams(p, { replace: true });
  };
  return { period, set, params };
}

export function PeriodFilter({ state, branches = true, children }: { state: ReturnType<typeof usePeriod>; branches?: boolean; children?: React.ReactNode }) {
  const { data: lookups } = useLookups();
  const years = useBookYears().data?.years ?? [];
  const { period, set } = state;
  const ranges: Record<string, { from: string; to: string }> = Object.fromEntries([
    ...Object.entries(PRESETS).map(([k, fn]) => [k, fn()] as const),
    ...years.map((y) => [`fy-${y.label}`, yearRange(y)] as const),
  ]);
  // Early in a year, "Today", "This month" and the year can be the same dates: keep showing the one that was chosen.
  const [picked, setPicked] = useState('');
  const matches = Object.keys(ranges).filter((k) => ranges[k]!.from === period.from && ranges[k]!.to === period.to);
  const preset = matches.includes(picked) ? picked : (matches[0] ?? 'custom');
  const pick = (key: string) => {
    if (!ranges[key]) return;
    setPicked(key);
    set(ranges[key]);
  };
  return (
    <FilterBar>
      <Select value={preset} onChange={(e) => pick(e.target.value)} className="sm:w-52" aria-label="Period">
        <option value="today">Today</option>
        <option value="month">This month</option>
        <option value="last-month">Last month</option>
        <option value="quarter">Last 3 months</option>
        {years.length > 0 && (
          <optgroup label="Financial year">
            {years.map((y) => (
              <option key={y.label} value={`fy-${y.label}`}>
                {y.label}
                {y.current ? ' (this year)' : ''}
              </option>
            ))}
          </optgroup>
        )}
        <option value="custom" disabled>
          Custom
        </option>
      </Select>
      <Input type="date" value={period.from} max={period.to} onChange={(e) => set({ from: e.target.value })} className="sm:w-40" aria-label="From" />
      <Input type="date" value={period.to} min={period.from} max={today()} onChange={(e) => set({ to: e.target.value })} className="sm:w-40" aria-label="To" />
      {branches && (lookups?.branches.length ?? 0) > 1 && (
        <Select value={period.branch_id ?? ''} onChange={(e) => set({ branch_id: e.target.value })} className="sm:w-44" aria-label="Branch">
          <option value="">All branches</option>
          {lookups?.branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      )}
      {children}
    </FilterBar>
  );
}
