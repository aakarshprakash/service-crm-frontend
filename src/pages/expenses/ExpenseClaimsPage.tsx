import { PageHeader } from '@/components/ui';
import { MoneyOutTabs } from '@/pages/accounts/accountsTabs';
import { ClaimsPanel } from './ClaimsPanel';

/**
 * Expense claims from technicians and staff. Approving books the expense; claims paid
 * from collected cash were already deducted from the technician's cash close.
 */
export default function ExpenseClaimsPage() {
  return (
    <>
      <PageHeader title="Expenses" description="What technicians and staff spent in the field and sent from the app. Approving a claim records it as an expense." />
      <MoneyOutTabs current="claims" />
      <ClaimsPanel />
    </>
  );
}
