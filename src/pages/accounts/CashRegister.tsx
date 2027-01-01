import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Building2, ChevronDown, ChevronLeft, ChevronRight, HandCoins, HelpCircle, Landmark, Lock, Printer, Users, Wallet, X } from 'lucide-react';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/auth/AuthProvider';
import { useStaffOptions } from '@/lib/hooks';
import { date, money, today } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button, Input, QueryState, Select } from '@/components/ui';
import { MethodLabel } from '@/components/domain';
import { IncomeDialog } from '@/pages/expenses/IncomePage';
import { ExpenseDialog } from '@/pages/expenses/ExpensesPage';
import { OfficeCloseBand, type OfficeClose } from './OfficeDayClose';

type Pair = { cash: number; bank: number };
/** A payment on an invoice, or income received without one (income_id set, no invoice). */
interface ReceiptLine { at: string | null; customer: string; phone: string | null; invoice_id: number | null; invoice_number: string | null; income_id: number | null; category: string | null; job: string | null; job_id?: number | null; ref: string | null; method: string; book: 'cash' | 'bank'; amount: number; entered_on?: string | null; entered_by?: string | null }
/** `amount` is what the register pays; `wallet_amount` is the rest of the bill, paid from the technician's office wallet (already paid when given). */
interface PaymentLine { expense_id: number; /** The staff claim it was approved from. */ claim_id?: number | null; user_id?: number | null; user?: string | null; category: string; description: string | null; ref: string | null; method: string; book: 'cash' | 'bank'; amount: number; wallet_amount?: number }
interface Group<L> { party: string; kind?: 'staff' | 'office' | 'online'; user_id?: number | null; lines: L[]; cash: number; bank: number }
/** Money moved between cash and the bank. A technician's bank deposit or a payment to them by UPI names the technician. */
interface Contra { transfer_id: number | null; technician_id?: number | null; technician?: string | null; particulars: string; ref: string | null; cash_in: number; bank_in: number; cash_out: number; bank_out: number }
interface Totals { cash_in: number; bank_in: number; cash_out: number; bank_out: number }
/** A short or extra office cash count, posted to the cash book on the day it was counted. */
interface Adjustment { particulars: string; cash_in: number; cash_out: number }
/** Cash a technician handed to the office that day. It stays cash, so it changes no total. */
interface Handover { technician_id: number; technician: string; amount: number }
/** Cash the office paid a technician from the drawer. It goes on their balance, so it changes no total either. */
interface Advance { technician_id: number; technician: string; amount: number; note: string | null }
/** Money put in a technician's office wallet (paid out that day) or given back from it (received). What they spend from it later isn't paid again. */
interface WalletMove { id: number; type: 'topup' | 'return'; technician_id: number; technician: string; amount: number; method: string; book: 'cash' | 'bank'; ref: string | null; note: string | null }
/** Where the cash is at this moment: the office drawer, what each technician still holds, and their office wallets. */
interface CashNow {
  date: string;
  office: number | null;
  office_counted: boolean;
  counted_on: string | null;
  needs_opening: boolean;
  technicians: { id: number; name: string; amount: number }[];
  with_technicians: number;
  wallets?: { id: number; name: string; amount: number }[];
  in_wallets?: number;
}
interface Day {
  date: string;
  opening: Pair;
  receipts: Group<ReceiptLine>[];
  payments: Group<PaymentLine>[];
  transfers: Contra[];
  adjustments: Adjustment[];
  handovers?: Handover[];
  advances?: Advance[];
  wallet?: WalletMove[];
  totals: Totals;
  closing: Pair;
  empty: boolean;
  /** The office's own cash count for this day, if it was closed on this day. */
  office_close: OfficeClose | null;
  /** On or before the last office close: office entries can't be changed. */
  locked: boolean;
}
interface Register { from: string; to: string; opening: Pair; days: Day[]; totals: Totals; closing: Pair; closed_through: string | null; cash_now?: CashNow }

const IN = 'text-emerald-700';
const OUT = 'text-red-700';

/** Dates are local calendar days: work at noon so no timezone moves them. */
const asDate = (d: string) => new Date(`${d}T12:00:00`);
const iso = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
const shift = (d: string, days: number) => {
  const t = asDate(d);
  t.setDate(t.getDate() + days);
  return iso(t);
};
/** Monday of the week the day falls in. */
const weekStart = (d: string) => shift(d, -((asDate(d).getDay() + 6) % 7));
const longDate = (d: string) => asDate(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** An amount in a ledger column: blank when there's nothing, the way the paper book is kept. */
function Amt({ v, tone, strong, className }: { v: number; tone?: string; strong?: boolean; className?: string }) {
  return <span className={cn('text-right tabular-nums', v ? tone : 'text-transparent', strong && 'font-semibold', className)}>{v ? money(v) : '0'}</span>;
}

/** What one technician collected on a day, for the week strip when the register shows only them. */
function collectedBy(d: Day, tech: number) {
  return d.receipts.filter((g) => g.user_id === tech).reduce((a, g) => a + g.cash + g.bank, 0);
}

/**
 * Daily cash register, kept like the paper book: one list down the page, a block per person with the customers
 * they collected from and what was paid to them, and four columns on the right, Received (cash, bank / UPI)
 * and Paid (cash, bank / UPI). The day ends with what's left in cash and in the bank.
 * `tech` narrows the page to one technician: their collections, expenses, payments from the office and handovers.
 */
export function CashRegister({ day, onDay, tech, onTech }: { day: string; onDay: (d: string) => void; tech: number | null; onTech: (id: number | null) => void }) {
  const monday = weekStart(day);
  const sunday = shift(monday, 6);
  // The whole week in one call: the strip shows which days have entries, the page shows the chosen one.
  const q = useQuery({ queryKey: ['books', 'register', monday], queryFn: () => api.get<Envelope<Register>>('/books/register', { from: monday, to: sunday > today() ? today() : sunday }).then((r) => r.data) });
  const { data: techs } = useStaffOptions('technician');
  const days = useMemo(() => new Map((q.data?.days ?? []).map((x) => [x.date, x])), [q.data]);
  const d = days.get(day);
  const latest = day >= today();
  const techName = techs?.find((t) => t.id === tech)?.name ?? null;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Button variant="secondary" size="sm" icon={<ChevronLeft className="h-4 w-4" />} aria-label="Previous week" onClick={() => onDay(shift(day, -7))} />
        <div className="order-first flex min-w-0 basis-full gap-1 overflow-x-auto pb-1 sm:order-none sm:basis-0 sm:flex-1 sm:pb-0" role="tablist" aria-label="Days of the week">
          {Array.from({ length: 7 }, (_, i) => shift(monday, i)).map((date) => {
            const x = days.get(date);
            const future = date > today();
            const on = date === day;
            const moved = x ? (tech ? collectedBy(x, tech) : x.totals.cash_in + x.totals.bank_in) : 0;
            return (
              <button
                key={date}
                type="button"
                role="tab"
                aria-selected={on}
                disabled={future}
                onClick={() => onDay(date)}
                className={cn(
                  'min-w-[3.25rem] flex-1 rounded-lg border px-2 py-1 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:min-w-[4.75rem]',
                  on ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200 bg-white hover:border-brand-300',
                  future && 'cursor-not-allowed opacity-40',
                )}
              >
                <span className={cn('flex items-center justify-between gap-1 text-[11px]', on ? 'text-white/70' : 'text-slate-500')}>
                  <span>
                    {asDate(date).toLocaleDateString('en-IN', { weekday: 'short' })} <span className={cn('text-sm font-semibold', on ? 'text-white' : 'text-slate-900')}>{asDate(date).getDate()}</span>
                  </span>
                  {x?.locked && <Lock className="h-3 w-3" aria-label="Closed" />}
                </span>
                <span className={cn('block truncate text-[11px] tabular-nums', on ? 'text-white/80' : moved ? 'text-emerald-700' : 'text-slate-400')}>
                  {future ? '' : !x ? '…' : moved ? `+${money(moved).replace(/\.00$/, '')}` : tech ? '–' : x.empty ? (x.handovers?.length ? 'Cash handed in' : 'Nothing') : 'Paid out only'}
                </span>
              </button>
            );
          })}
        </div>
        <Button variant="secondary" size="sm" icon={<ChevronRight className="h-4 w-4" />} aria-label="Next week" disabled={sunday >= today()} onClick={() => onDay(shift(day, 7) > today() ? today() : shift(day, 7))} />
        <Input type="date" value={day} max={today()} onChange={(e) => e.target.value && onDay(e.target.value)} className="h-9 w-36" aria-label="Go to a date" />
        <Select value={tech ? String(tech) : ''} onChange={(e) => onTech(e.target.value ? Number(e.target.value) : null)} className="h-9 w-44" aria-label="Technician">
          <option value="">All technicians</option>
          {techs?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        {!latest && (
          <Button variant="ghost" size="sm" onClick={() => onDay(today())}>
            Today
          </Button>
        )}
      </div>

      <QueryState loading={q.isLoading} error={q.error} onRetry={q.refetch}>
        {d && <DayPage d={d} now={d.date === today() ? q.data?.cash_now : undefined} tech={tech ? { id: tech, name: techName ?? 'this technician' } : null} onAll={() => onTech(null)} />}
      </QueryState>
    </>
  );
}

/** An invoice or job number in a line's detail: opens in a new tab, so the register stays where it was. */
function NewTabLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">
      {children}
    </Link>
  );
}

/** The non-empty parts of a line's detail, separated by commas ('' when there are none). */
function joinParts(parts: ReactNode[]): ReactNode {
  const kept = parts.filter((p) => p !== null && p !== undefined && p !== '');
  return kept.length ? kept.map((p, i) => <Fragment key={i}>{i > 0 && ', '}{p}</Fragment>) : '';
}

/** One line of the book. A line can sit in any of the four columns; a bank move fills one Received and one Paid. */
interface Row { key: string; dir: 'in' | 'out' | 'move'; main: ReactNode; sub: ReactNode; method: string | null; inCash: number; inBank: number; outCash: number; outBank: number }
/** Everything for one person or source, the way the paper book writes "From Anwar …" then "To Anwar …". */
interface Block { key: string; name: string; note?: string; rank: number; rows: Row[]; userId?: number; handed?: number; advanced?: Advance[] }

/** One claim on the claims page, whatever was decided on it. */
const claimLink = (id: number) => `/accounts/expense-claims?claim=${id}&status=all`;

function toBlocks(d: Day): Block[] {
  const blocks = new Map<string, Block>();
  const block = (key: string, name: string, rank: number, note?: string, userId?: number) => {
    let b = blocks.get(key);
    if (!b) blocks.set(key, (b = { key, name, note, rank, rows: [], userId }));
    else b.rank = Math.min(b.rank, rank);
    return b;
  };
  // A staff member's lines go together by who they are, whatever name an expense was paid to.
  const person = (id: number | null | undefined, name: string, rank: number) => (id ? block(`u${id}`, name, rank, undefined, id) : block(name.trim().toLowerCase(), name, rank));

  for (const g of d.receipts) {
    const b = g.kind === 'office' ? block('office', 'Office counter', 2, 'Paid at the office') : g.kind === 'online' ? block('online', 'Paid online', 3, 'Customers who paid by payment link') : person(g.user_id, g.party, 0);
    for (const l of g.lines) {
      b.rows.push({
        key: l.income_id ? `inc-${l.income_id}` : `${l.invoice_id}-${l.at}-${l.ref}`,
        dir: 'in',
        main: (
          <Link to={l.invoice_id ? `/invoices/${l.invoice_id}` : '/accounts/income'} className="font-medium text-slate-900 hover:underline">
            {l.customer}
          </Link>
        ),
        sub: joinParts([
          // Not typed in on the day the money was received. First, so a long line never cuts it off.
          l.entered_on ? <span className="text-amber-700">entered {date(l.entered_on)}{l.entered_by && ` by ${l.entered_by}`}</span> : null,
          l.phone,
          l.invoice_id && l.invoice_number ? <NewTabLink to={`/invoices/${l.invoice_id}`}>{l.invoice_number}</NewTabLink> : l.invoice_number ?? l.category,
          l.job_id && l.job ? <NewTabLink to={`/jobs/${l.job_id}`}>{l.job}</NewTabLink> : l.job,
        ]),
        method: l.book === 'bank' ? l.method : null,
        inCash: l.book === 'cash' ? l.amount : 0,
        inBank: l.book === 'bank' ? l.amount : 0,
        outCash: 0,
        outBank: 0,
      });
    }
  }

  for (const g of d.payments) {
    for (const l of g.lines) {
      const b = person(l.user_id, l.user_id ? l.user ?? g.party : g.party === 'Not named' ? 'Other payments' : g.party, 1);
      b.rows.push({
        key: `exp-${l.expense_id}`,
        dir: 'out',
        main: <span className="font-medium text-slate-900">{l.category}</span>,
        sub: joinParts([
          l.description,
          l.ref,
          l.wallet_amount ? <span className="text-violet-700">{money(l.wallet_amount)} more from their wallet, not paid again</span> : null,
          l.claim_id ? <NewTabLink to={claimLink(l.claim_id)}>View claim</NewTabLink> : null,
        ]),
        method: l.book === 'bank' ? l.method : null,
        inCash: 0,
        inBank: 0,
        outCash: l.book === 'cash' ? l.amount : 0,
        outBank: l.book === 'bank' ? l.amount : 0,
      });
    }
  }

  // Cash handed to the office, and cash the office paid them, sit with the technician even on a day they collected nothing.
  for (const h of d.handovers ?? []) {
    const b = person(h.technician_id, h.technician, 0);
    b.handed = (b.handed ?? 0) + h.amount;
  }
  for (const a of d.advances ?? []) {
    const b = person(a.technician_id, a.technician, 0);
    (b.advanced ??= []).push(a);
  }
  // Wallet money is paid out when it is given, so it is a real line with an amount, like any other payment.
  for (const w of d.wallet ?? []) {
    const topup = w.type === 'topup';
    person(w.technician_id, w.technician, 0).rows.push({
      key: `wal-${w.id}`,
      dir: topup ? 'out' : 'in',
      main: (
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
          <Wallet className="h-3.5 w-3.5 text-violet-500" aria-hidden /> {topup ? 'Wallet money given' : 'Wallet money returned'}
        </span>
      ),
      sub: joinParts([w.note, w.ref]),
      method: w.book === 'bank' ? w.method : null,
      inCash: !topup && w.book === 'cash' ? w.amount : 0,
      inBank: !topup && w.book === 'bank' ? w.amount : 0,
      outCash: topup && w.book === 'cash' ? w.amount : 0,
      outBank: topup && w.book === 'bank' ? w.amount : 0,
    });
  }

  const move = (t: Contra, i: number): Row => ({
    key: `t-${i}`,
    dir: 'move',
    main: <span className="font-medium text-slate-900">{t.particulars}</span>,
    sub: t.ref ?? '',
    method: null,
    inCash: t.cash_in,
    inBank: t.bank_in,
    outCash: t.cash_out,
    outBank: t.bank_out,
  });
  // A technician's bank deposit or a UPI payment to them is theirs; the office's own moves are listed together.
  const office: Row[] = [];
  d.transfers.forEach((t, i) => (t.technician_id ? person(t.technician_id, t.technician ?? 'Technician', 0).rows.push(move(t, i)) : office.push(move(t, i))));

  const people = [...blocks.values()].sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  if (office.length) {
    people.push({ key: 'moves', name: 'Bank deposits and withdrawals', note: 'Money moved between cash and the bank: it leaves one column and enters the other.', rank: 4, rows: office });
  }
  if (d.adjustments?.length) {
    people.push({
      key: 'count',
      name: 'Office cash count',
      rank: 5,
      rows: d.adjustments.map((a, i) => ({
        key: `a-${i}`,
        dir: a.cash_in ? ('in' as const) : ('out' as const),
        main: <span className="font-medium text-slate-900">{a.particulars}</span>,
        sub: '',
        method: null,
        inCash: a.cash_in,
        inBank: 0,
        outCash: a.cash_out,
        outBank: 0,
      })),
    });
  }
  return people;
}

const sumRows = (rows: Row[]): Totals => ({
  cash_in: rows.reduce((a, r) => a + r.inCash, 0),
  bank_in: rows.reduce((a, r) => a + r.inBank, 0),
  cash_out: rows.reduce((a, r) => a + r.outCash, 0),
  bank_out: rows.reduce((a, r) => a + r.outBank, 0),
});

/** Particulars, then Received (cash, bank / UPI) and Paid (cash, bank / UPI), with ruled columns like the paper book. */
const GRID = 'md:grid md:grid-cols-[minmax(0,1fr)_6.75rem_6.75rem_6.75rem_6.75rem] md:gap-0';
const COL = 'hidden px-3 md:block';
const RULE_IN = 'md:border-l md:border-slate-200';
const RULE_OUT = 'md:border-l-[3px] md:border-double md:border-slate-300';

function DayPage({ d, now, tech, onAll }: { d: Day; now?: CashNow; tech: { id: number; name: string } | null; onAll: () => void }) {
  const { can } = useAuth();
  const all = useMemo(() => toBlocks(d), [d]);
  const blocks = tech ? all.filter((b) => b.userId === tech.id) : all;
  const [help, setHelp] = useState(false);
  // One technician: what they collected and what was paid to them, from their own lines (an advance by UPI is
  // money changing hands, not collected, so it stays out). Everyone: the day's totals from the books.
  const totals = tech ? sumRows(blocks.flatMap((b) => b.rows).filter((r) => r.dir !== 'move')) : d.totals;
  const received = totals.cash_in + totals.bank_in;
  const paid = totals.cash_out + totals.bank_out;
  // Bank deposits and withdrawals sit in both a Received and a Paid column: say so, or the totals look inflated.
  const moved = tech ? 0 : d.transfers.reduce((a, t) => a + t.cash_in + t.bank_in, 0);
  // The forms open over the register, dated the day on screen; saving refreshes this page.
  const [adding, setAdding] = useState<'income' | 'expense' | null>(null);
  const empty = tech ? !blocks.length : d.empty && !d.handovers?.length && !d.advances?.length && !d.wallet?.length;
  const holds = tech && now ? now.technicians.find((t) => t.id === tech.id)?.amount ?? 0 : null;

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card print:rounded-none print:border-0 print:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b-2 border-navy-900 px-4 py-3">
        <h2 className="flex flex-wrap items-center gap-x-2 text-lg font-bold tracking-tight text-navy-900">
          {longDate(d.date)}
          {d.locked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              <Lock className="h-3 w-3" aria-hidden /> Day closed
            </span>
          )}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          {/* Everything that goes into the register can be recorded from here, dated the day on screen. */}
          {can('expenses.manage') && !d.locked && (
            <>
              <Button variant="secondary" size="sm" icon={<ArrowDownLeft className="h-4 w-4 text-emerald-700" />} onClick={() => setAdding('income')}>
                Add money
              </Button>
              <Button variant="secondary" size="sm" icon={<ArrowUpRight className="h-4 w-4 text-red-700" />} onClick={() => setAdding('expense')}>
                Add expense
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" icon={<Printer className="h-4 w-4" />} aria-label="Print" title="Print" onClick={() => window.print()} />
        </div>
      </div>

      {tech && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-brand-100 bg-brand-50 px-4 py-2 text-sm text-brand-900">
          <span>
            Showing <strong>{tech.name}</strong> only
          </span>
          {holds !== null && (
            <span>
              Holds <strong className="tabular-nums">{money(holds)}</strong> now
            </span>
          )}
          <button type="button" onClick={onAll} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline print:hidden">
            <X className="h-3.5 w-3.5" aria-hidden /> Show everyone
          </button>
        </div>
      )}

      {/* The day in three numbers, before any detail. */}
      {!empty && (
        <div className="grid gap-px border-b border-slate-200 bg-slate-200 sm:grid-cols-3">
          <DayFigure label={tech ? 'Collected' : 'Received'} amount={received} sign="+" tone={IN} cash={totals.cash_in} bank={totals.bank_in} />
          <DayFigure label={tech ? 'Paid to them' : 'Paid'} amount={paid} sign="−" tone={OUT} cash={totals.cash_out} bank={totals.bank_out} />
          <DayFigure
            label={received - paid >= 0 ? 'Left over' : 'Paid more'}
            amount={Math.abs(received - paid)}
            sign={received - paid >= 0 ? '+' : '−'}
            tone={received - paid >= 0 ? 'text-navy-900' : OUT}
            cash={totals.cash_in - totals.cash_out}
            bank={totals.bank_in - totals.bank_out}
            signed
          />
        </div>
      )}
      {moved > 0 && !empty && (
        <p className="border-b border-slate-200 bg-amber-50/60 px-4 py-1.5 text-xs text-amber-900">
          {money(moved)} moved between cash and the bank. It shows under both Received and Paid, so it is counted in both totals above.
        </p>
      )}

      {!tech && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-slate-200 bg-slate-50 px-4 py-2 text-sm">
          <span className="text-slate-600">Start of the day</span>
          <span>
            Cash <strong className="tabular-nums text-slate-900">{money(d.opening.cash)}</strong>
          </span>
          <span>
            Bank / UPI <strong className="tabular-nums text-slate-900">{money(d.opening.bank)}</strong>
          </span>
          <button type="button" onClick={() => setHelp((v) => !v)} aria-expanded={help} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline print:hidden">
            <HelpCircle className="h-3.5 w-3.5" /> How to read this <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', help && 'rotate-180')} />
          </button>
        </div>
      )}
      {help && !tech && (
        <ul className="list-disc space-y-1 border-b border-slate-200 bg-white px-4 py-2.5 pl-8 text-sm text-slate-600 print:hidden">
          <li>Each heading is a person. Under a technician are the customers they collected from, what they spent, and what the office paid them; under anyone else is what the office received from or paid to them.</li>
          <li><span className={IN}>Received</span> is money that came in, <span className={OUT}>Paid</span> is money that went out. Each has a Cash column and a Bank / UPI column.</li>
          <li>A technician’s cash counts as received on the day the customer paid, even if they hand it over later. Handed over and paid lines show cash changing hands inside the company.</li>
          <li>Money put in a technician’s office wallet is paid on the day it is given. What they spend from it is not paid again; only what the wallet couldn’t cover shows.</li>
          <li>The total for a person is on the last line of their block. The total for the whole day is at the bottom.</li>
        </ul>
      )}

      {empty ? (
        <div className="px-4 py-10 text-center">
          <p className="font-semibold text-slate-900">{tech ? `Nothing for ${tech.name} on this day` : 'Nothing was received or paid on this day'}</p>
          <p className="mt-1 text-sm text-slate-500">
            {tech ? 'Their collections, expenses, payments and handovers appear here as they are recorded.' : 'Payments technicians collect, bills paid at the office, and money received or paid appear here as they are recorded.'}
          </p>
        </div>
      ) : (
        <div role="table" aria-label="Money received and paid">
          {/* Column heads, two rows like the ruled book: Received | Paid, then Cash | Bank / UPI under each. */}
          <div role="row" className={cn('hidden border-b border-slate-200 text-xs font-medium', GRID)}>
            <span className="px-4 pt-2" />
            <span role="columnheader" className={cn('col-span-2 px-3 pt-2 text-center text-sm font-semibold', IN, RULE_IN)}>
              Received
            </span>
            <span role="columnheader" className={cn('col-span-2 px-3 pt-2 text-center text-sm font-semibold', OUT, RULE_OUT)}>
              Paid
            </span>
            <span className="px-4 pb-1.5 pt-0.5 text-slate-500">Details</span>
            <span role="columnheader" className={cn('px-3 pb-1.5 pt-0.5 text-right text-slate-500', RULE_IN)}>Cash</span>
            <span role="columnheader" className="px-3 pb-1.5 pt-0.5 text-right text-slate-500">Bank / UPI</span>
            <span role="columnheader" className={cn('px-3 pb-1.5 pt-0.5 text-right text-slate-500', RULE_OUT)}>Cash</span>
            <span role="columnheader" className="px-3 pb-1.5 pt-0.5 text-right text-slate-500">Bank / UPI</span>
          </div>

          {blocks.map((b) => (
            <section key={b.key} aria-label={b.name} className="border-b border-slate-200">
              <div className={cn('flex items-baseline justify-between gap-3', GRID)}>
                <h3 className="px-4 pb-0.5 pt-2.5 text-[15px] font-semibold text-navy-900">
                  {b.name}
                  {b.note && <span className="ml-2 text-xs font-normal text-slate-500">{b.note}</span>}
                </h3>
                <span className={cn('h-full', COL, RULE_IN)} />
                <span className={cn('h-full', COL)} />
                <span className={cn('h-full', COL, RULE_OUT)} />
                <span className={cn('h-full', COL)} />
              </div>
              <ul>
                {b.rows.map((r) => (
                  <BookLine key={r.key} r={r} />
                ))}
              </ul>
              {b.advanced?.map((a, i) => (
                <InfoLine key={`adv-${i}`} icon={<Wallet className="h-3.5 w-3.5 shrink-0 text-brand-500" aria-hidden />}>
                  Paid {money(a.amount)} in cash by the office{a.note ? `: ${a.note}` : ''}
                </InfoLine>
              ))}
              {!!b.handed && <InfoLine icon={<HandCoins className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />}>Handed {money(b.handed)} in cash to the office</InfoLine>}
              {b.rows.length > 1 && <BlockTotal name={b.name} rows={b.rows} />}
            </section>
          ))}

          {!tech && (
            <div role="row" className={cn('flex items-center justify-between gap-3 border-t-2 border-navy-900 bg-slate-50 text-sm font-semibold', GRID)}>
              <span className="px-4 py-2.5 text-slate-900">Total for the day</span>
              <Amt v={d.totals.cash_in} tone={IN} strong className={cn(COL, 'py-2.5', RULE_IN)} />
              <Amt v={d.totals.bank_in} tone={IN} strong className={cn(COL, 'py-2.5')} />
              <Amt v={d.totals.cash_out} tone={OUT} strong className={cn(COL, 'py-2.5', RULE_OUT)} />
              <Amt v={d.totals.bank_out} tone={OUT} strong className={cn(COL, 'py-2.5')} />
              <span className="px-4 py-2.5 text-right tabular-nums md:hidden">
                <span className={cn('block', IN)}>+ {money(d.totals.cash_in + d.totals.bank_in)}</span>
                <span className={cn('block', OUT)}>− {money(d.totals.cash_out + d.totals.bank_out)}</span>
              </span>
            </div>
          )}
        </div>
      )}

      {/* The evening check: what's left in cash and in the bank, worked out as a sum. For everyone only. */}
      {!tech && (
        <>
          <div className="grid gap-px border-t-2 border-navy-900 bg-slate-200 sm:grid-cols-2">
            <Closing label={now ? 'Cash so far today' : 'Cash at the end of the day'} hint="All the company’s cash: in the office and with technicians. Office wallet money was paid when given, so it is not in here." opening={d.opening.cash} came={d.totals.cash_in} went={d.totals.cash_out} closing={d.closing.cash} />
            <Closing label={now ? 'Bank / UPI so far today' : 'Bank / UPI at the end of the day'} hint="Should match the bank statement." opening={d.opening.bank} came={d.totals.bank_in} went={d.totals.bank_out} closing={d.closing.bank} />
          </div>
          {now && <WhereTheCashIs now={now} />}
          <OfficeCloseBand date={d.date} close={d.office_close ?? null} locked={!!d.locked} isToday={d.date === today()} />
        </>
      )}
      {adding === 'income' && <IncomeDialog income={null} defaultDate={d.date} onClose={() => setAdding(null)} />}
      {adding === 'expense' && <ExpenseDialog expense={null} defaultDate={d.date} onClose={() => setAdding(null)} />}
    </article>
  );
}

/** Cash changing hands inside the company (handed over, paid to them): shown under the person, in no column. */
function InfoLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className={GRID}>
      <p className="flex items-center gap-2 py-1 pl-6 pr-4 text-xs text-slate-600">
        {icon}
        {children}
      </p>
      <span className={cn(COL, RULE_IN)} />
      <span className={COL} />
      <span className={cn(COL, RULE_OUT)} />
      <span className={COL} />
    </div>
  );
}

const ICON = {
  in: <ArrowDownLeft className={cn('h-3.5 w-3.5', IN)} aria-label="Received" />,
  out: <ArrowUpRight className={cn('h-3.5 w-3.5', OUT)} aria-label="Paid" />,
  move: <ArrowLeftRight className="h-3.5 w-3.5 text-slate-400" aria-label="Moved" />,
};

function BookLine({ r }: { r: Row }) {
  // On a phone the four columns fold into one amount: + received, − paid, or a move between cash and bank.
  const phone =
    r.dir === 'move'
      ? { text: money(Math.max(r.inCash, r.inBank)), tone: 'text-slate-700', note: r.outCash ? 'Cash → bank' : 'Bank → cash' }
      : r.dir === 'in'
        ? { text: `+ ${money(r.inCash + r.inBank)}`, tone: IN, note: r.inBank ? 'Bank / UPI' : 'Cash' }
        : { text: `− ${money(r.outCash + r.outBank)}`, tone: OUT, note: r.outBank ? 'Bank / UPI' : 'Cash' };

  return (
    <li className={cn('flex items-start justify-between gap-3 text-sm hover:bg-slate-50', GRID)}>
      <span className="flex min-w-0 items-start gap-2 py-1.5 pl-6 pr-3">
        <span className="mt-1 shrink-0">{ICON[r.dir]}</span>
        <span className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
          <span className="block shrink-0 break-words">{r.main}</span>
          {(r.sub || r.method) && (
            <span className="block truncate text-xs text-slate-500">
              {r.sub}
              {r.method && (
                <>
                  {r.sub ? ', ' : ''}
                  <MethodLabel method={r.method} />
                </>
              )}
            </span>
          )}
        </span>
      </span>
      <Amt v={r.inCash} tone={IN} className={cn(COL, 'py-1.5', RULE_IN)} />
      <Amt v={r.inBank} tone={IN} className={cn(COL, 'py-1.5')} />
      <Amt v={r.outCash} tone={OUT} className={cn(COL, 'py-1.5', RULE_OUT)} />
      <Amt v={r.outBank} tone={OUT} className={cn(COL, 'py-1.5')} />
      <span className="shrink-0 py-1.5 pr-4 text-right md:hidden">
        <span className={cn('block font-medium tabular-nums', phone.tone)}>{phone.text}</span>
        <span className="block text-[11px] text-slate-500">{phone.note}</span>
      </span>
    </li>
  );
}

/** One of the three figures at the top of the day, with its cash and bank parts underneath. */
function DayFigure({ label, amount, sign, tone, cash, bank, signed }: { label: string; amount: number; sign: '+' | '−'; tone: string; cash: number; bank: number; signed?: boolean }) {
  const part = (v: number) => (signed && v < 0 ? `− ${money(-v)}` : money(v));
  return (
    <div className="bg-white px-4 py-2">
      <p className="text-xs text-slate-600">{label}</p>
      <p className={cn('text-lg font-bold tracking-tight tabular-nums sm:text-xl', tone)}>
        {amount ? `${sign} ` : ''}
        {money(amount)}
      </p>
      <p className="hidden text-[11px] tabular-nums text-slate-500 sm:block">
        Cash {part(cash)} · Bank / UPI {part(bank)}
      </p>
    </div>
  );
}

/** The last line of a person's block: what they brought in and what was paid to them, column by column. */
function BlockTotal({ name, rows }: { name: string; rows: Row[] }) {
  const t = sumRows(rows);
  return (
    <div className={cn('flex items-center justify-between gap-3 border-t border-dashed border-slate-200 text-sm', GRID)}>
      <span className="truncate py-1.5 pl-6 pr-3 text-slate-600">Total for {name}</span>
      <Amt v={t.cash_in} tone={IN} strong className={cn(COL, 'py-1.5', RULE_IN)} />
      <Amt v={t.bank_in} tone={IN} strong className={cn(COL, 'py-1.5')} />
      <Amt v={t.cash_out} tone={OUT} strong className={cn(COL, 'py-1.5', RULE_OUT)} />
      <Amt v={t.bank_out} tone={OUT} strong className={cn(COL, 'py-1.5')} />
      <span className="shrink-0 py-1.5 pr-4 text-right text-sm font-semibold tabular-nums md:hidden">
        {t.cash_in + t.bank_in > 0 && <span className={cn('block', IN)}>+ {money(t.cash_in + t.bank_in)}</span>}
        {t.cash_out + t.bank_out > 0 && <span className={cn('block', OUT)}>− {money(t.cash_out + t.bank_out)}</span>}
      </span>
    </div>
  );
}

/**
 * Today only: the cash split by where it physically is. The book's single cash figure mixes the office
 * drawer with what technicians still carry, which is what makes an evening count hard to match.
 */
function WhereTheCashIs({ now }: { now: CashNow }) {
  const [open, setOpen] = useState(false);
  const counted = now.counted_on ? new Date(`${now.counted_on}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : null;
  return (
    <section aria-label="Where the cash is right now" className="border-t border-slate-200 bg-slate-50 px-4 py-3 print:hidden">
      <h3 className="text-sm font-semibold text-navy-900">Where the cash is right now</h3>
      <div className={cn('mt-2 grid gap-2 sm:grid-cols-2', !!now.in_wallets && 'lg:grid-cols-3')}>
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
          <p className="flex items-center gap-2 text-sm text-slate-600"><Building2 className="h-4 w-4 text-slate-400" aria-hidden /> In the office</p>
          <p className="text-lg font-bold tabular-nums text-navy-900">{now.office === null ? 'Not counted yet' : money(now.office)}</p>
          <p className="text-xs text-slate-500">
            {now.office === null
              ? 'Count the office cash once with “Count cash and close” below. From then on this is worked out for you.'
              : now.office_counted
                ? 'Counted today.'
                : `What the drawer should hold, worked forward from the count on ${counted}.`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
          <p className="flex items-center gap-2 text-sm text-slate-600"><Users className="h-4 w-4 text-slate-400" aria-hidden /> With technicians</p>
          <p className="text-lg font-bold tabular-nums text-navy-900">{money(now.with_technicians)}</p>
          {now.technicians.length ? (
            <>
              <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                Held by {now.technicians.length} {now.technicians.length === 1 ? 'person' : 'people'}: collections and payments <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
              </button>
              {open && (
                <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-sm">
                  {now.technicians.map((t) => (
                    <li key={t.id} className="flex justify-between gap-3">
                      <span className="truncate text-slate-700">{t.name}</span>
                      <span className={cn('tabular-nums', t.amount < 0 ? OUT : 'text-slate-900')}>{money(t.amount)}</span>
                    </li>
                  ))}
                  <li className="pt-1">
                    <Link to="/accounts/cash-close" className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                      <Landmark className="h-3.5 w-3.5" /> Take cash from technicians
                    </Link>
                  </li>
                </ul>
              )}
            </>
          ) : (
            <p className="text-xs text-slate-500">Everything collected has been handed over.</p>
          )}
        </div>
        {!!now.in_wallets && (
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
            <p className="flex items-center gap-2 text-sm text-slate-600"><Wallet className="h-4 w-4 text-slate-400" aria-hidden /> In office wallets</p>
            <p className="text-lg font-bold tabular-nums text-navy-900">{money(now.in_wallets)}</p>
            <p className="text-xs text-slate-500">Given to technicians only for expenses and already paid in this register. Not handed over with their collections.</p>
            <Link to="/accounts/cash-close?tab=wallets" className="text-xs font-medium text-brand-700 hover:underline">
              See {now.wallets?.length === 1 ? `${now.wallets[0]!.name}’s wallet` : `all ${now.wallets?.length ?? ''} wallets`}
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

function Closing({ label, hint, opening, came, went, closing }: { label: string; hint: string; opening: number; came: number; went: number; closing: number }) {
  return (
    <div className="bg-white px-4 py-2.5">
      <p className="text-sm text-slate-600">{label}</p>
      <p className={cn('text-xl font-bold tracking-tight tabular-nums', closing < 0 ? OUT : 'text-navy-900')}>{money(closing)}</p>
      <p className="text-xs tabular-nums text-slate-500">
        {money(opening)} at the start <span className={IN}>+ {money(came)} received</span> <span className={OUT}>− {money(went)} paid</span>
      </p>
      <p className="text-xs text-slate-500 print:hidden">{hint}</p>
    </div>
  );
}
