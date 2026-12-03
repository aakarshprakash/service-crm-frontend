import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import type { CashClose } from '@/lib/types';
import { Button, Field, Modal, Textarea } from '@/components/ui';

/** The undo button for a handover made by mistake (shown on each technician's latest handover). */
export function RevertButton({ onClick, size = 'sm' }: { onClick: () => void; size?: 'sm' | 'md' }) {
  return (
    <Button
      size={size}
      variant="ghost"
      className="text-slate-600"
      icon={<Undo2 className="h-4 w-4" />}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      Revert
    </Button>
  );
}

/**
 * Undo a handover completely: as if the day was never closed. The receipts and expense claims are free again,
 * cash taken into the office or bank for it is removed from the books, and the day can be closed afresh.
 */
export function RevertHandoverDialog({ close, onClose, onDone }: { close: CashClose; onClose: () => void; onDone?: () => void }) {
  const [reason, setReason] = useState('');
  const m = useApiMutation(() => api.post(`/accounts/cash-close/${close.id}/revert`, { reason }), {
    invalidate: [['cash-closes'], ['cash-overview'], ['cash-close'], ['cash-summary'], ['books']],
    toastValidation: false,
    onSuccess: () => {
      onClose();
      onDone?.();
    },
  });
  const deposited = close.total_deposited ?? 0;
  return (
    <Modal
      open
      onClose={onClose}
      title="Revert this handover?"
      description={`${close.technician?.name ?? 'Technician'} · ${date(close.close_date)} · handed over ${money(close.amount_confirmed)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button variant="danger" loading={m.isPending} disabled={!reason.trim()} onClick={() => m.mutate(undefined)}>
            Revert
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <ul className="list-disc space-y-1 rounded-lg bg-slate-50 py-3 pl-8 pr-3 text-slate-700">
          <li>The day goes back to not closed, as if it was never handed over.</li>
          <li>Its receipts and expense claims are free again, and the cash counts as still with the technician.</li>
          {deposited > 0 && (
            <li>
              The {money(deposited)} taken into the office or bank for it is removed from the books.
            </li>
          )}
          <li>The technician, or an admin on their behalf, closes the day again.</li>
        </ul>
        {(fieldError(m.error, 'cash_close') || fieldError(m.error, 'status')) && (
          <p className="rounded-lg bg-red-50 p-3 text-red-700">{fieldError(m.error, 'cash_close') ?? fieldError(m.error, 'status')}</p>
        )}
        <Field label="Why is it being reverted?" required error={fieldError(m.error, 'reason')} hint="Kept in the audit log.">
          <Textarea rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
