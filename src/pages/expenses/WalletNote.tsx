import { Wallet } from 'lucide-react';
import { money } from '@/lib/format';
import { cn } from '@/lib/utils';

/** A claim's bill and the part of it the technician's office wallet pays. */
export interface WalletSplit {
  amount: number;
  wallet_amount?: number;
}

/** What is left for the cash they hand over, once their wallet has paid its part. */
export const cashPart = (c: WalletSplit) => c.amount - (c.wallet_amount ?? 0);

/** "₹270 from wallet, ₹30 from collection": where the money for this expense comes from. Nothing when no wallet pays. */
export function WalletNote({ claim, className }: { claim: WalletSplit; className?: string }) {
  if (!claim.wallet_amount) return null;
  const rest = cashPart(claim);
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium text-violet-700', className)}>
      <Wallet className="h-3 w-3 shrink-0" aria-hidden />
      {rest ? `${money(claim.wallet_amount)} from wallet, ${money(rest)} from collection` : 'Paid from office wallet'}
    </span>
  );
}
