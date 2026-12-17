import { useState } from 'react';
import { Calculator } from 'lucide-react';
import { money, toMajor, toMinor } from '@/lib/format';
import { Button, Input } from '@/components/ui';

const NOTES = [500, 200, 100, 50, 20, 10];

/** Counts notes one kind at a time, so the amount entered is what is really on the table. Cheques are added to it. */
export function NoteCounter({ cheques = 0, onUse }: { cheques?: number; onUse: (amount: string) => void }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState<Record<number, string>>({});
  const [coins, setCoins] = useState('');
  const total = NOTES.reduce((sum, n) => sum + n * 100 * (Number(count[n]) || 0), 0) + toMinor(coins) + cheques;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
        <Calculator className="h-4 w-4" aria-hidden /> Count by notes
      </button>
    );
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-3">
        {NOTES.map((n) => (
          <label key={n} className="flex items-center gap-2 text-sm text-slate-700">
            <span className="w-14 shrink-0 tabular-nums">₹{n} ×</span>
            <Input inputMode="numeric" maxLength={4} placeholder="0" className="h-9 text-right tabular-nums" aria-label={`Number of ₹${n} notes`} value={count[n] ?? ''} onChange={(e) => setCount({ ...count, [n]: e.target.value.replace(/\D/g, '') })} />
          </label>
        ))}
        <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700 sm:col-span-3">
          <span className="shrink-0">Coins and others ₹</span>
          <Input inputMode="decimal" maxLength={8} placeholder="0" className="h-9 w-28 text-right tabular-nums" value={coins} onChange={(e) => setCoins(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-200 pt-3 text-sm">
        <span className="text-slate-600">
          Total <strong className="tabular-nums text-slate-900">{money(total)}</strong>
          {cheques > 0 && <span className="text-slate-500"> with {money(cheques)} in cheques</span>}
        </span>
        <span className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
          <Button size="sm" disabled={total <= 0} onClick={() => { onUse(toMajor(total)); setOpen(false); }}>Use this total</Button>
        </span>
      </div>
    </div>
  );
}
