import { Fragment, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useIsFetching, useIsMutating, useQueryClient } from '@tanstack/react-query';
import {
  Bell, Boxes, Building2, CalendarCheck, ChevronDown, ChevronsLeft, ChevronsRight, ClipboardList, CreditCard, FileBarChart, FileSignature, Gauge, Hammer, Home, Inbox, Landmark,
  LayoutDashboard, LifeBuoy, ListChecks, LogIn, LogOut, MapPin, Menu, Package, PackageCheck, Receipt, Settings, SlidersHorizontal, Sparkles, UserCircle, Users, Wallet, WifiOff, Wrench, X,
} from 'lucide-react';
import { useAuth } from '@/auth/AuthProvider';
import { api, setToken } from '@/lib/api';
import { relative } from '@/lib/format';
import { useMyNotifications, useOnline } from '@/lib/hooks';
import { notificationPath } from '@/lib/notificationLink';
import { cn, getPosition } from '@/lib/utils';
import type { NotificationItem } from '@/lib/types';
import { Avatar, Button, SearchInput, Spinner, toast } from '@/components/ui';
import { PageGuide } from '@/components/tutorial';
import { Logo, LogoMark, PoweredBy } from '@/components/brand';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { QuickActions } from './QuickActions';
import { PageErrorBoundary } from '@/components/PageErrorBoundary';
import { APP_VERSION, WhatsNew, useWhatsNew } from '@/components/whatsNew';
import { useSparesSummary } from '@/pages/spares/sparesParts';
import { STEPS, stepCount, type StepKey } from '@/pages/spares/sparesSteps';
import { AlertDot, AlertRays } from '@/components/AlertRays';
import { WebPushPrompt, useKeepWebPush, useWebPush } from '@/components/BrowserNotifications';
import { useApprovalSummary, useDecidesSomething } from '@/pages/approvals/useApprovals';

interface NavChild {
  to: string;
  label: string;
  show: boolean;
  end?: boolean;
  /** A small heading shown above the first item of each group inside the sub-menu. */
  group?: string;
  /** Numbered step of a process, shown in a circle before the label. */
  step?: number;
  /** Items waiting there, shown after the label when above zero. */
  count?: number;
  /** Other pages that belong to this item (its tabs), so it stays highlighted on them. */
  also?: string[];
  /** Short code shown on the item; typed in the top search bar, it opens the page (e.g. "A2"). */
  code?: string;
  /** Code shown on the group's heading (set on the group's first item); it opens that first item. */
  groupCode?: string;
  /** The colour of the item's group: its heading dot and its code badge. */
  tone?: Tone;
}

type Tone = 'home' | 'daily' | 'in' | 'out' | 'reports' | 'people' | 'steps';
/** One colour per kind of work: the group heading's dot, and the code badge (normal / on the open page). Full class names, so Tailwind keeps them. */
const TONE: Record<Tone, { dot: string; badge: string; on: string }> = {
  home: { dot: 'bg-teal-400', badge: 'border-teal-400/45 text-teal-300', on: 'border-teal-300 bg-teal-400/15 text-teal-200' },
  daily: { dot: 'bg-emerald-400', badge: 'border-cyan-400/45 text-cyan-300', on: 'border-indigo-200 bg-indigo-400/20 text-white' },
  in: { dot: 'bg-amber-400', badge: 'border-amber-400/45 text-amber-300', on: 'border-amber-300 bg-amber-400/15 text-amber-200' },
  out: { dot: 'bg-rose-400', badge: 'border-rose-400/45 text-rose-300', on: 'border-rose-300 bg-rose-400/15 text-rose-200' },
  reports: { dot: 'bg-violet-400', badge: 'border-violet-400/45 text-violet-300', on: 'border-violet-300 bg-violet-400/15 text-violet-200' },
  people: { dot: 'bg-sky-400', badge: 'border-sky-400/45 text-sky-300', on: 'border-sky-300 bg-sky-400/15 text-sky-200' },
  // The SAPRE steps take the orange of their P.
  steps: { dot: 'bg-orange-400', badge: 'border-orange-400/45 text-orange-300', on: 'border-orange-300 bg-orange-400/15 text-orange-200' },
};

/** The small code beside a menu item: quiet, brighter on the page you're on. */
function CodeBadge({ code, on }: { code: string; on: boolean }) {
  return (
    <span title={`Shortcut: type ${code} in the search bar`} className={cn('ml-auto shrink-0 rounded-md border px-1.5 text-[11px] font-semibold leading-[18px] tabular-nums', on ? 'border-white/40 text-white' : 'border-white/15 text-slate-400')}>
      {code}
    </span>
  );
}

/** Every code in the menu with the page it opens, for the search bar. */
function navCodes(sections: NavSection[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const sec of sections)
    for (const item of sec.items) {
      if (item.code) out.set(item.code.toUpperCase(), item.children?.[0]?.to ?? item.to);
      for (const c of item.children ?? []) {
        if (c.code) out.set(c.code.toUpperCase(), c.to);
        if (c.groupCode) out.set(c.groupCode.toUpperCase(), c.to);
      }
    }
  return out;
}

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  show: boolean;
  end?: boolean;
  /** Sub-menu: the item becomes an expandable group. */
  children?: NavChild[];
  /** Code shown beside the item (single items) or the group's name (its items are numbered after it: A, then A1, A2…). */
  code?: string;
  /** Items waiting there (single items), shown after the label when above zero. */
  count?: number;
  /** Too much is waiting: the item glows red so it is noticed from any page. */
  urgent?: boolean;
}

/** A labelled block of the sidebar ("Service", "Finance"…). */
interface NavSection {
  label?: string;
  items: NavItem[];
}

const icon = (C: typeof Home) => <C className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />;

const SPARE_STEP_LABEL: Record<StepKey, string> = { billing: 'nav.sparesBilling', inspection: 'nav.sparesInspection', dispatch: 'nav.sparesDispatch', ow: 'nav.sparesOwBilling' };

function useNav(): NavSection[] {
  const { t } = useTranslation();
  const { user, can } = useAuth();
  const { pathname } = useLocation();
  // The step counts are only fetched while the SAPRE menu is open (on its pages).
  const spares = useSparesSummary({}, !!user && can('spares.view') && pathname.startsWith('/spares')).data;
  // What waits for this person's decision, counted beside "Approvals".
  const decides = useDecidesSomething();
  const approvals = useApprovalSummary(!!user && user.role !== 'technician' && user.role !== 'super_admin' && can('dashboard.view')).data;
  if (!user) return [];

  if (user.role === 'super_admin') {
    return [
      {
        label: t('section.platform'),
        items: [
          { to: '/admin', label: t('nav.overview'), icon: icon(Gauge), show: true, end: true },
          { to: '/admin/tenants', label: t('nav.tenants'), icon: icon(Building2), show: true },
          { to: '/admin/plans', label: t('nav.plans'), icon: icon(CreditCard), show: true },
        ],
      },
    ];
  }
  if (user.role === 'technician') {
    return [
      {
        items: [
          { to: '/tech', label: t('nav.home'), icon: icon(Home), show: true, end: true },
          { to: '/tech/jobs', label: t('nav.myJobs'), icon: icon(ClipboardList), show: true },
          { to: '/tech/cash', label: t('nav.myCash'), icon: icon(Wallet), show: true },
          { to: '/tech/parts', label: t('nav.parts'), icon: icon(Package), show: true },
          { to: '/tech/me', label: t('nav.me'), icon: icon(CalendarCheck), show: true },
        ],
      },
    ];
  }

  const accounts = can('accounts.view');
  return [
    {
      items: [
        { to: '/dashboard', code: 'D', label: t('nav.dashboard'), icon: icon(LayoutDashboard), show: can('dashboard.view') },
        { to: '/approvals', code: 'W', label: t('nav.approvals'), icon: icon(ListChecks), show: can('dashboard.view') && decides, count: approvals?.total, urgent: (approvals?.alert ?? true) && (approvals?.total ?? 0) > APPROVALS_URGENT },
      ],
    },
    {
      label: t('section.service'),
      items: [
        { to: '/jobs', code: 'J', label: t('nav.jobs'), icon: icon(Wrench), show: can('jobs.view') },
        { to: '/enquiries', code: 'Q', label: t('nav.enquiries'), icon: icon(Inbox), show: can('enquiries.view') },
        { to: '/service-locations', code: 'L', label: t('nav.serviceLocations'), icon: icon(MapPin), show: can('jobs.view') },
        { to: '/customers', code: 'C', label: t('nav.customers'), icon: icon(Users), show: can('customers.view') },
      ],
    },
    {
      label: t('section.finance'),
      items: [
        { to: '/estimates', code: 'E', label: t('nav.estimates'), icon: icon(FileSignature), show: can('estimates.view') },
        { to: '/invoices', code: 'I', label: t('nav.invoices'), icon: icon(Receipt), show: can('invoices.view') },
        {
          to: '/accounts',
          label: t('nav.accounts'),
          icon: icon(Landmark),
          show: accounts || can('cash.verify'),
          code: 'A',
          children: [
            // In the order a day goes: see where things stand, check the day, then money in, money out, and the books.
            // The register is the day's desk: cash from technicians, claims, money in and out, and closing the day.
            { to: '/accounts', label: t('nav.accountsOverview'), show: accounts, end: true, code: 'A1', tone: 'home' },
            { to: '/accounts/register', label: t('nav.dailyRegister'), show: accounts, group: t('nav.groupDaily'), code: 'A2', tone: 'daily' },
            { to: '/accounts/cash-close', label: t('nav.cashClose'), show: can('cash.verify'), group: t('nav.groupDaily'), code: 'A3', tone: 'daily' },
            { to: can('payments.record') ? '/accounts/receipts' : '/accounts/income', label: t('nav.receipts'), show: can('payments.record') || can('expenses.manage'), group: t('nav.groupIn'), also: ['/accounts/income'], code: 'A4', tone: 'in' },
            { to: '/accounts/receivables', label: t('nav.receivables'), show: accounts, group: t('nav.groupIn'), code: 'A5', tone: 'in' },
            { to: '/accounts/expenses', label: t('nav.expenses'), show: can('expenses.manage'), group: t('nav.groupOut'), also: ['/accounts/expense-claims'], code: 'A6', tone: 'out' },
            { to: '/accounts/ledger', label: t('nav.ledger'), show: accounts, group: t('nav.groupReports'), code: 'A7', tone: 'reports' },
            { to: '/accounts/profit-loss', label: t('nav.profitLoss'), show: accounts, group: t('nav.groupReports'), code: 'A8', tone: 'reports' },
            { to: '/accounts/financial-years', label: t('nav.financialYears'), show: accounts, group: t('nav.groupReports'), code: 'A9', tone: 'reports' },
          ],
        },
      ],
    },
    {
      label: t('section.stock'),
      items: [
        { to: '/inventory', code: 'S', label: t('nav.inventory'), icon: icon(Boxes), show: can('inventory.view') },
        {
          to: '/spares',
          label: t('nav.spares'),
          icon: icon(PackageCheck),
          show: can('spares.view'),
          code: 'P',
          // In the order the work goes: see where things stand, find a part, then the numbered steps, then reports.
          children: [
            // Codes down the menu as in Accounts; the four steps share one code on their heading (P3 opens step 1).
            { to: '/spares', label: t('nav.sparesOverview'), show: true, end: true, code: 'P1', tone: 'home' as const },
            { to: '/spares/register', label: t('nav.sparesRegister'), show: true, code: 'P2', tone: 'home' as const },
            ...STEPS.map((st, i) => ({ to: st.to, label: t(SPARE_STEP_LABEL[st.key]), show: true, step: st.n, count: stepCount(st.key, spares), group: t('nav.groupSparesSteps'), tone: 'steps' as const, ...(i === 0 ? { groupCode: 'P3' } : {}) })),
            { to: '/spares/reports', label: t('nav.sparesReports'), show: true, group: t('nav.groupSparesMore'), code: 'P4', tone: 'reports' as const },
          ],
        },
        { to: '/assets', code: 'T', label: t('nav.assets'), icon: icon(Hammer), show: can('assets.view') },
      ],
    },
    {
      label: t('section.people'),
      items: [
        // One Employees page: whoever handles payroll gets the HR page with salaries, others the staff list without pay.
        { to: can('payroll.manage') ? '/hr/employees' : '/team', code: 'U', label: t('nav.employees'), icon: icon(Users), show: can('payroll.manage') || can('users.view') },
        {
          to: '/hr/attendance',
          label: t('nav.groupAttendanceLeave'),
          icon: icon(CalendarCheck),
          show: can('hr.view') || can('leave.approve') || can('hr.manage'),
          children: [
            { to: '/hr', label: t('nav.hrToday'), show: can('hr.view'), end: true, code: 'H1', tone: 'daily' },
            { to: '/hr/attendance', label: t('nav.attendance'), show: can('hr.view'), code: 'H3', tone: 'daily' },
            { to: '/hr/trips', label: t('nav.trips'), show: can('hr.view'), code: 'H2', tone: 'daily' },
            { to: '/hr/leave', label: t('nav.leave'), show: can('leave.approve'), code: 'H4', tone: 'daily' },
            { to: '/hr/corrections', label: t('nav.punchCorrections'), show: can('hr.manage'), code: 'H10', tone: 'daily' },
          ],
        },
        {
          to: '/hr/payroll',
          label: t('nav.groupPayroll'),
          icon: icon(Wallet),
          show: can('payroll.manage'),
          children: [
            { to: '/hr/payroll', label: t('nav.payroll'), show: true, code: 'H5', tone: 'in' },
            { to: '/hr/overtime', label: t('nav.overtime'), show: true, code: 'H11', tone: 'in' },
            { to: '/hr/salary-advances', label: t('nav.salaryAdvances'), show: true, code: 'H6', tone: 'in' },
            { to: '/hr/salary-components', label: t('nav.salaryComponents'), show: true, code: 'H8', tone: 'in' },
          ],
        },
        {
          to: '/hr/rules',
          label: t('nav.hrSettings'),
          icon: icon(SlidersHorizontal),
          show: can('settings.manage'),
          children: [{ to: '/hr/rules', label: t('nav.attendanceRules'), show: true, code: 'H9', tone: 'reports' }],
        },
        { to: '/me', code: 'M', label: t('nav.me'), icon: icon(UserCircle), show: can('self.service') },
      ],
    },
    {
      label: t('section.insights'),
      items: [{ to: '/reports', code: 'R', label: t('nav.reports'), icon: icon(FileBarChart), show: can('reports.view') }],
    },
    {
      label: t('section.admin'),
      items: [{ to: '/settings', code: 'G', label: t('nav.settings'), icon: icon(Settings), show: can('settings.manage') }],
    },
    {
      items: [{ to: '/help', label: t('nav.help'), icon: icon(LifeBuoy), show: true }],
    },
  ];
}

/**
 * A thin moving line under the header while anything is loading or saving. It appears only after a short
 * delay, so quick requests don't flicker, and tells people the app is working rather than stuck.
 */
function ActivityBar() {
  const busy = useIsFetching() + useIsMutating() > 0;
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setShow(false);
      return;
    }
    const t = setTimeout(() => setShow(true), 350);
    return () => clearTimeout(t);
  }, [busy]);
  return (
    <div className="sticky top-16 z-20 h-0 print:hidden" aria-hidden>
      {show && (
        <div className="h-0.5 overflow-hidden bg-brand-100">
          <div className="h-full w-1/3 animate-activity rounded-full bg-brand-600" />
        </div>
      )}
    </div>
  );
}

/** Sections with hidden items removed, and empty sections dropped. */
function visible(sections: NavSection[]): NavSection[] {
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => i.show).map((i) => (i.children ? { ...i, children: i.children.filter((c) => c.show) } : i)) }))
    .filter((s) => s.items.length);
}

const COLLAPSE_KEY = 'servon.sidebar.collapsed';

/** More job approvals than this waiting, and the sidebar item glows red. */
const APPROVALS_URGENT = 3;

/** Red outline and glow on an item with too much waiting; it stops moving once that page is open. */
function UrgentGlow({ still }: { still: boolean }) {
  return (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-lg bg-red-500/10 ring-1 ring-inset ring-red-500/70" />
      {!still && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-lg shadow-alert ring-1 ring-inset ring-red-400 motion-safe:animate-alert-glow" />}
    </>
  );
}

function itemClass(active: boolean, collapsed: boolean) {
  return cn(
    'group relative flex items-center gap-3 rounded-lg py-2 text-[13.5px] font-medium transition-colors',
    collapsed ? 'justify-center px-0' : 'px-3',
    active ? 'bg-white/[0.08] text-white' : 'text-slate-300/90 hover:bg-white/[0.05] hover:text-white',
  );
}

/** Left accent on the active item (brand blue → teal, like the logo). */
function ActiveBar({ show }: { show: boolean }) {
  return show ? <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-gradient-to-b from-brand-500 to-accent-500" /> : null;
}

function NavGroup({ item, collapsed, onExpand }: { item: NavItem; collapsed: boolean; onExpand: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname;
  // The group's own path and below, or any of its pages (Workforce groups share /hr, so each page decides).
  const inside = path === item.to || path.startsWith(item.to + '/') || !!item.children?.some((c) => path === c.to || (!c.end && path.startsWith(c.to + '/')));
  const [open, setOpen] = useState(inside);
  useEffect(() => {
    if (inside) setOpen(true);
  }, [inside]);
  const children = item.children ?? [];

  if (collapsed) {
    return (
      <button
        type="button"
        title={item.label}
        aria-label={item.label}
        onClick={() => {
          onExpand();
          setOpen(true);
          if (!inside && children[0]) navigate(children[0].to);
        }}
        className={cn(itemClass(inside, true), 'w-full')}
      >
        <ActiveBar show={inside} />
        {item.icon}
      </button>
    );
  }

  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn(itemClass(false, false), 'w-full', inside && 'text-white')}>
        {item.icon}
        <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="min-w-0 leading-snug">{item.label}</span>
          {item.code && (
            <span title={`Type ${item.code}1, ${item.code}2… in the search bar to open a page`} className="rounded-md bg-orange-500 px-1.5 text-[11px] font-bold leading-[18px] text-white">
              {item.code}
            </span>
          )}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mb-1 ml-[1.32rem] mt-0.5 space-y-0.5 border-l border-white/10 pl-3">
          {children.map((c, i) => (
            <Fragment key={c.to}>
            {c.group && c.group !== children[i - 1]?.group && (
              <p className="relative flex items-center justify-between gap-2 px-3 pb-0.5 pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {/* The group's dot sits on the sub-menu's line. */}
                {c.tone && <span className={cn('absolute -left-[16.5px] top-[17px] h-2 w-2 rounded-full ring-2 ring-navy-900', TONE[c.tone].dot)} aria-hidden />}
                <span>{c.group}</span>
                {c.groupCode && c.tone && (
                  <span title={`Shortcut: type ${c.groupCode} in the search bar`} className={cn('shrink-0 rounded-md border px-1 text-[11px] font-semibold normal-case leading-[18px] tracking-normal tabular-nums', TONE[c.tone].badge)}>
                    {c.groupCode}
                  </span>
                )}
              </p>
            )}
            <NavLink
              to={c.to}
              end={c.end}
              className={({ isActive }) =>
                cn('flex items-center gap-2 rounded-md py-1.5 text-[13px] transition-colors', c.step !== undefined ? 'pl-1.5 pr-2' : 'px-3', isActive || c.also?.some((p) => location.pathname.startsWith(p)) ? 'bg-white/[0.08] font-medium text-white' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white')
              }
            >
              {({ isActive }) => {
                const on = isActive || !!c.also?.some((p) => location.pathname.startsWith(p));
                return (
                  <>
                    {c.step !== undefined && (
                      <span aria-hidden className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums', on ? 'bg-brand-500 text-white' : 'bg-white/10 text-slate-300')}>{c.step}</span>
                    )}
                    <span className="min-w-0 flex-1 leading-snug">{c.step !== undefined && <span className="sr-only">Step {c.step}: </span>}{c.label}</span>
                    {!!c.count && <span className="shrink-0 rounded-full bg-amber-400/15 px-1.5 text-[11px] font-semibold tabular-nums text-amber-200" title={`${c.count} waiting`}>{c.count.toLocaleString('en-IN')}</span>}
                    {c.code && c.tone && (
                      <span title={`Shortcut: type ${c.code} in the search bar`} className={cn('shrink-0 rounded-md border px-1 text-[11px] font-semibold leading-[18px] tabular-nums', on ? TONE[c.tone].on : TONE[c.tone].badge)}>
                        {c.code}
                      </span>
                    )}
                  </>
                );
              }}
            </NavLink>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

function Sidebar({ sections, collapsed, onToggle, onExpand, onNews, mobile }: { sections: NavSection[]; collapsed: boolean; onToggle?: () => void; onExpand: () => void; onNews: () => void; mobile?: boolean }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <div className="flex h-full flex-col bg-navy-900 bg-[radial-gradient(120%_60%_at_0%_0%,rgba(37,99,235,0.18),transparent_60%)]">
      <div className={cn('flex h-16 shrink-0 items-center', collapsed ? 'justify-center px-2' : 'justify-between pl-5 pr-3')}>
        <Link to="/" aria-label="Servon home" className="flex items-center">
          {collapsed ? <LogoMark className="h-8 w-auto" /> : <Logo tone="dark" size="sm" />}
        </Link>
        {!mobile && !collapsed && onToggle && (
          <button type="button" onClick={onToggle} className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={t('shell.collapse')} title={t('shell.collapse')}>
            <ChevronsLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {user?.tenant && !collapsed && (
        <div className="mx-3 mb-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
          <p className="truncate text-[13px] font-semibold text-white" title={user.tenant.name}>
            {user.tenant.name}
          </p>
          <p className="truncate text-[11px] text-slate-400">{t(`role.${user.role}`)}</p>
        </div>
      )}

      <nav className={cn('scroll-dark scroll-fade flex-1 overflow-y-auto pb-4 pt-1', collapsed ? 'pl-2 pr-0.5' : 'pl-3 pr-1.5')} aria-label={t('shell.mainNav')}>
        {sections.map((section, i) => (
          <div key={section.label ?? i} className={cn(i > 0 && 'mt-4')}>
            {section.label &&
              (collapsed ? (
                <div className="mx-2 mb-2 border-t border-white/10" />
              ) : (
                <p className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">{section.label}</p>
              ))}
            <div className="space-y-0.5">
              {section.items.map((item) =>
                item.children ? (
                  <NavGroup key={item.to} item={item} collapsed={collapsed} onExpand={onExpand} />
                ) : (
                  <NavLink key={item.to} to={item.to} end={item.end} title={collapsed ? item.label : undefined} className={({ isActive }) => itemClass(isActive, collapsed)}>
                    {({ isActive }) => (
                      <>
                        {item.urgent && <UrgentGlow still={isActive} />}
                        <ActiveBar show={isActive} />
                        {collapsed && item.urgent && item.count ? (
                          <span className="relative">
                            {item.icon}
                            <AlertDot live={!isActive} className="absolute -right-1 -top-1 h-2.5 w-2.5 bg-red-500" />
                          </span>
                        ) : (
                          item.icon
                        )}
                        {!collapsed && <span className="truncate">{item.label}</span>}
                        {!collapsed && !!item.count ? (
                          <span className={cn('ml-auto flex shrink-0 items-center', item.urgent ? 'gap-3' : 'gap-1.5')}>
                            {item.urgent ? (
                              <span className="relative flex" title={`${item.count} waiting`}>
                                {!isActive && <AlertRays />}
                                <span className="relative rounded-full bg-red-500 px-1.5 text-[11px] font-semibold tabular-nums text-white">{item.count.toLocaleString('en-IN')}</span>
                              </span>
                            ) : (
                              <span className="rounded-full bg-amber-400/15 px-1.5 text-[11px] font-semibold tabular-nums text-amber-200" title={`${item.count} waiting`}>
                                {item.count.toLocaleString('en-IN')}
                              </span>
                            )}
                            {item.code && <CodeBadge code={item.code} on={isActive} />}
                          </span>
                        ) : (
                          !collapsed && item.code && <CodeBadge code={item.code} on={isActive} />
                        )}
                      </>
                    )}
                  </NavLink>
                ),
              )}
            </div>
          </div>
        ))}
      </nav>

      <div className={cn('shrink-0 border-t border-white/10', collapsed ? 'p-2' : 'p-3')}>
        {collapsed ? (
          onToggle && (
            <button type="button" onClick={onToggle} className="flex w-full justify-center rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={t('shell.expand')} title={t('shell.expand')}>
              <ChevronsRight className="h-4 w-4" />
            </button>
          )
        ) : (
          <>
            <button type="button" onClick={onNews} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-400 hover:bg-white/[0.05] hover:text-white">
              <Sparkles className="h-3.5 w-3.5 text-accent-400" />
              <span>
                Servon v{APP_VERSION} · {t('shell.whatsNew')}
              </span>
            </button>
            <PoweredBy tone="dark" className="px-3 pb-1" />
          </>
        )}
      </div>
    </div>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  const sections = visible(useNav());
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const location = useLocation();
  const navigate = useNavigate();
  const online = useOnline();
  const isTech = user?.role === 'technician';
  const [showNews, setShowNews] = useWhatsNew(user?.role !== 'super_admin' && !!user);
  const tabs = sections.flatMap((s) => s.items);
  useKeepWebPush();

  useEffect(() => setOpen(false), [location.pathname]);
  const setCollapse = (v: boolean) => {
    setCollapsed(v);
    try {
      localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  const stopImpersonating = async () => {
    const res = await api.post<{ data: { user: typeof user; token?: string } }>('/impersonation/stop');
    if (res.data.token) setToken(res.data.token);
    setUser(res.data.user);
    navigate('/admin/tenants');
  };

  const trialDays =
    user?.tenant?.status === 'trial' && user.tenant.trial_ends_at
      ? Math.max(0, Math.ceil((new Date(user.tenant.trial_ends_at).getTime() - Date.now()) / 86400000))
      : null;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 lg:block', collapsed ? 'w-[72px]' : 'w-64')}>
        <Sidebar sections={sections} collapsed={collapsed} onToggle={() => setCollapse(!collapsed)} onExpand={() => setCollapse(false)} onNews={() => setShowNews(true)} />
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-xl animate-fade-in">
            <button className="absolute right-3 top-4 z-10 rounded-lg p-1 text-slate-400 hover:text-white" onClick={() => setOpen(false)} aria-label={t('shell.closeMenu')}>
              <X className="h-5 w-5" />
            </button>
            <Sidebar sections={sections} collapsed={false} mobile onExpand={() => undefined} onNews={() => setShowNews(true)} />
          </aside>
        </div>
      )}

      <div className={cn('transition-[padding] duration-200 print:!pl-0', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        {user?.impersonating && (
          <div className="flex items-center justify-center gap-3 bg-amber-500 px-4 py-2 text-sm font-medium text-amber-950">
            {t('shell.impersonating', { name: user.name, company: user.tenant?.name })}
            <Button size="sm" variant="secondary" onClick={stopImpersonating}>
              {t('shell.returnToAdmin')}
            </Button>
          </div>
        )}
        {trialDays !== null && !isTech && <div className="bg-brand-gradient px-4 py-2 text-center text-sm font-medium text-white">{t('shell.trial', { count: trialDays })}</div>}
        {!online && (
          <div className="flex items-center justify-center gap-2 bg-red-600 px-4 py-2 text-sm font-medium text-white" role="alert">
            <WifiOff className="h-4 w-4" /> {t('common.offline')}
          </div>
        )}

        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label={t('shell.openMenu')}>
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/" className="lg:hidden" aria-label="Servon home">
            <LogoMark className="h-7 w-auto" />
          </Link>
          {user?.role !== 'super_admin' && <GlobalSearch codes={navCodes(sections)} />}
          <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
            {!isTech && user?.role !== 'super_admin' && <QuickActions />}
            {!isTech && user?.role !== 'super_admin' && user?.abilities.includes('punch') && <PunchButton />}
            <LanguageSwitcher className="hidden sm:block" />
            {user?.role !== 'super_admin' && <NotificationBell />}
            <UserMenu onNews={() => setShowNews(true)} />
          </div>
        </header>

        <ActivityBar />
        <main className={cn('mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8', isTech && 'pb-24 lg:pb-6')}>
          <PageGuide />
          {/* A page's code loads on first visit: the menu and header stay put, only this area waits. */}
          <Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading">
                <Spinner className="h-7 w-7" />
              </div>
            }
          >
            <PageErrorBoundary resetKey={location.pathname}>
              <Outlet />
            </PageErrorBoundary>
          </Suspense>
        </main>
      </div>

      {/* Technician bottom tab bar (mobile) */}
      {isTech && (
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {tabs.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium', isActive ? 'text-brand-600' : 'text-slate-500')}
            >
              {item.icon}
              {/* Two short lines rather than an ellipsis: Malayalam and Hindi labels run longer. */}
              <span className="line-clamp-2 max-w-full px-0.5 text-center leading-tight">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
      <WhatsNew open={showNews} onClose={() => setShowNews(false)} />
      {!showNews && <WebPushPrompt />}
    </div>
  );
}

/** Avatar menu: profile, language (on small screens), what's new, sign out. */
function UserMenu({ onNews }: { onNews: () => void }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!user) return null;
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-slate-100" aria-label={t('shell.account')}>
        <Avatar name={user.name} />
        <span className="hidden max-w-[9rem] truncate text-sm font-medium text-slate-700 md:block">{user.name}</span>
        <ChevronDown className="hidden h-4 w-4 text-slate-400 md:block" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-40 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lift animate-fade-in">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email ?? user.phone}</p>
            <p className="mt-1 text-xs text-slate-500">{t(`role.${user.role}`)}</p>
          </div>
          <div className="py-1">
            <MenuLink to="/profile" icon={<UserCircle className="h-4 w-4" />} onClick={() => setOpen(false)}>
              {t('shell.profile')}
            </MenuLink>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNews();
              }}
              className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              <Sparkles className="h-4 w-4 text-slate-400" /> {t('shell.whatsNew')}
            </button>
          </div>
          <div className="border-t border-slate-100 px-4 py-2 sm:hidden">
            <LanguageSwitcher />
          </div>
          <div className="border-t border-slate-100 py-1">
            <button type="button" role="menuitem" onClick={logout} className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-red-600 hover:bg-red-50">
              <LogOut className="h-4 w-4" /> {t('nav.logout')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MenuLink({ to, icon: i, children, onClick }: { to: string; icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <Link to={to} role="menuitem" onClick={onClick} className="flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
      <span className="text-slate-400">{i}</span>
      {children}
    </Link>
  );
}

/** Office staff punch in / out from the header (geo-fenced when the company turns it on). */
function PunchButton() {
  const { t } = useTranslation();
  const { user, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const on = user?.punch_status === 'in';
  const punch = async () => {
    setBusy(true);
    try {
      const pos = await getPosition(8000).catch(() => null); // the server decides whether location is required
      const res = await api.post<{ message?: string }>('/punch', { type: on ? 'out' : 'in', source: 'web', ...(pos ?? {}) });
      toast.success(res.message ?? t('common.done'));
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" variant={on ? 'secondary' : 'success'} loading={busy} icon={on ? <LogOut className="h-4 w-4" /> : <LogIn className="h-4 w-4" />} onClick={punch} className="whitespace-nowrap" title={on ? t('punch.out') : t('punch.in')}>
      <span className="hidden sm:inline">{on ? t('punch.out') : t('punch.in')}</span>
    </Button>
  );
}

function GlobalSearch({ codes }: { codes: Map<string, string> }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [value, setValue] = useState('');
  const target = user?.role === 'technician' ? '/tech/jobs' : '/jobs';
  return (
    <form
      className="hidden w-full max-w-md sm:block"
      onSubmit={(e) => {
        e.preventDefault();
        const typed = value.trim();
        if (!typed) return;
        // A menu code ("A2") opens that page; anything else searches jobs.
        const page = codes.get(typed.toUpperCase());
        if (page) {
          setValue('');
          navigate(page);
          return;
        }
        navigate(`${target}?search=${encodeURIComponent(typed)}`);
      }}
    >
      <SearchInput value={value} onChange={setValue} delay={0} placeholder={t('shell.search')} />
    </form>
  );
}

function NotificationBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const { data } = useMyNotifications();
  const unread = (data?.meta.unread as number) ?? 0;
  const popups = useWebPush();
  const popupsOn = useRef(false);
  popupsOn.current = popups.state === 'on';

  // Pop up what arrived since the last check (job started / completed …); the first load only sets the mark.
  const lastSeen = useRef<number | null>(null);
  const openRef = useRef<(n: NotificationItem) => void>(() => {});
  useEffect(() => {
    const items = data?.data;
    if (!items) return;
    const seen = lastSeen.current;
    // With browser pop-ups on, the same news would show twice.
    if (seen !== null && !popupsOn.current) {
      items
        .filter((n) => !n.read_at && n.id > seen)
        .slice(0, 3)
        .reverse()
        .forEach((n) => toast.notify(n.title ?? t('notifications.title'), n.message, () => openRef.current(n)));
    }
    lastSeen.current = Math.max(seen ?? 0, ...items.map((n) => n.id));
  }, [data, t]);

  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const clearAll = () =>
    api
      .post('/notifications/clear')
      .then(() => qc.invalidateQueries({ queryKey: ['my-notifications'] }))
      .catch(() => toast.error(t('notifications.updateFailed')));

  const openItem = (n: NotificationItem) => {
    setOpen(false);
    const path = notificationPath(n, { role: user?.role, can });
    if (path) navigate(path);
    if (!n.id) return; // a test pop-up is not in the bell
    api.post('/notifications/read', { ids: [n.id] }).then(() => qc.invalidateQueries({ queryKey: ['my-notifications'] })).catch(() => toast.error(t('notifications.updateFailed')));
  };
  openRef.current = openItem;

  // From public/sw.js: a pop-up has just arrived (refresh the bell), or was clicked (open what it is about here).
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.kind === 'servon-push') qc.invalidateQueries({ queryKey: ['my-notifications'] });
      if (e.data?.kind === 'servon-open') {
        e.ports[0]?.postMessage('opened');
        const { type, data: about } = e.data.note as { type?: string; data?: Record<string, unknown> };
        openRef.current({ id: Number(about?.notification_id) || 0, type: type ?? '', data: about ?? {} } as NotificationItem);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    navigator.serviceWorker.startMessages();
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [qc]);

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={t('notifications.label', { count: unread })}>
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-12 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lift animate-fade-in">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold">{t('notifications.title')}</p>
            {!!data?.data.length && (
              <button className="text-xs font-medium text-slate-500 hover:text-red-600 hover:underline" onClick={clearAll}>
                {t('notifications.clearAll', 'Clear all')}
              </button>
            )}
          </div>
          <div className="scroll-light max-h-96 overflow-y-auto">
            {!data?.data.length && <p className="px-4 py-10 text-center text-sm text-slate-500">{t('notifications.empty')}</p>}
            {data?.data.map((n) => (
              <button key={n.id} onClick={() => openItem(n)} className={cn('block w-full border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50', !n.read_at && 'bg-brand-50/50')}>
                <div className="flex items-start gap-2">
                  {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" />}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-600">{n.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{relative(n.created_at)}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
          {popups.state === 'off' && (
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
              <p className="text-xs text-slate-600">{t('popups.bellOff')}</p>
              <button type="button" disabled={popups.busy} className="shrink-0 text-xs font-semibold text-brand-600 hover:underline disabled:opacity-60" onClick={popups.turnOn}>
                {t('popups.turnOn')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
