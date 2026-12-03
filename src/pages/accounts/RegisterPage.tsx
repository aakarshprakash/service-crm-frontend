import { useSearchParams } from 'react-router';
import { today } from '@/lib/format';
import { PageHeader } from '@/components/ui';
import { CashRegister } from './CashRegister';
import { DailyDesk } from './DailyDesk';

/**
 * The accountant's day on one screen: what is waiting (cash from technicians, staff claims), the day's money in
 * and out like the paper register, the buttons to record anything, and counting the cash to close the day.
 */
export default function RegisterPage() {
  const [params, setParams] = useSearchParams();
  const day = params.get('day') || today();
  const tech = Number(params.get('tech')) || null;
  // Keep the other filter when one changes; today and "everyone" are the defaults, left out of the address.
  const go = (next: { day?: string; tech?: number | null }) => {
    const d = next.day ?? day;
    const t = next.tech === undefined ? tech : next.tech;
    setParams({ ...(d === today() ? {} : { day: d }), ...(t ? { tech: String(t) } : {}) }, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Daily register"
        description="Cash from technicians, staff claims, money in and out, and the day’s close, in one place."
      />
      <DailyDesk />
      <CashRegister day={day} onDay={(d) => go({ day: d })} tech={tech} onTech={(t) => go({ tech: t })} />
    </>
  );
}
