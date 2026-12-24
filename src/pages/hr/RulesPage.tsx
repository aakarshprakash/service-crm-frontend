import { PageHeader } from '@/components/ui';
import { AttendanceRules } from '@/pages/settings/AttendanceRules';

/** Workforce → Setup: the same attendance & pay rules as in Settings, where HR looks for them. */
export default function RulesPage() {
  return (
    <>
      <PageHeader title="Attendance & pay rules" description="Working hours, what late arrivals, short days and overtime do to pay, and where staff may punch in." />
      <AttendanceRules />
    </>
  );
}
