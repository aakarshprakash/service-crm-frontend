import type { HelpTopic } from '../helpTypes';

// Keep in step with the Accounts screens: whenever they change, change this too (English only).
export const accounts: HelpTopic = {
  id: 'accounts',
  title: 'Accounts',
  intro: 'Money in and out: collections, technicians’ cash, expenses, dues and your books. Everything is on a cash basis: income counts when it is received.',
  abilities: ['accounts.view', 'cash.verify', 'expenses.manage', 'payments.record'],
  sections: [
    {
      id: 'setup',
      title: 'Set up once',
      steps: [
        {
          title: 'Opening balances, bank and UPI accounts',
          who: 'Admin or accountant',
          points: [
            'In Ledger, use Opening balances (at the top) to enter the cash and bank you start with, so balances are right from day one.',
            'Add your UPI accounts and expense categories in Settings → Master data. Payments and expenses are recorded against them.',
          ],
          links: [
            { to: '/accounts/ledger', label: 'Ledger', ability: 'accounts.view' },
            { to: '/settings', label: 'Settings', ability: 'settings.manage' },
          ],
        },
      ],
    },
    {
      id: 'daily',
      title: 'Every day',
      steps: [
        {
          title: 'Money comes in',
          who: 'Technicians and office',
          points: [
            'Technicians record what the customer paid (cash, UPI, cheque) when they complete a visit. The invoice is made by itself.',
            'Money received at the office: open the invoice and press Record payment.',
            'Customers at the counter: make a counter bill with New invoice; parts come off the branch’s stock.',
          ],
          links: [
            { to: '/invoices', label: 'Invoices', ability: 'invoices.view' },
            { to: '/invoices/walk-in/new', label: 'New counter bill', ability: 'billing.walkin' },
          ],
        },
        {
          title: 'Technicians hand in their cash',
          who: 'Technicians, then accounts',
          points: [
            'At the end of the day each technician confirms in the app the cash and cheques they hold. Days are closed in order.',
            'In Cash close, open a submitted close, enter the amount you actually counted (a remark is needed if it differs), and record the deposit.',
            'Forgot to close? Close cash on behalf of a technician submits it for them.',
          ],
          links: [{ to: '/accounts/cash-close', label: 'Cash close', ability: 'cash.verify' }],
        },
        {
          title: 'Work through the daily register',
          who: 'Accountant',
          points: [
            '“Waiting for you” lists technicians’ cash hand-overs and staff expense claims. Count & take checks a hand-over and puts the cash in the office or the bank in one step.',
            'Add money and Add expense record anything else for the day. Received and Paid each have a Cash and a Bank / UPI column.',
            'At the end of the day, Count cash and close locks the day’s office entries.',
          ],
          links: [{ to: '/accounts/register', label: 'Daily register', ability: 'accounts.view' }],
        },
        {
          title: 'Record spending',
          who: 'Accountant',
          points: [
            'Every expense gets a category; link it to a staff member or branch if you want to report on it later.',
            'Staff send expense claims (fuel, parking…) from the app with a receipt photo; approve them under Expenses → claims.',
          ],
          links: [
            { to: '/accounts/expenses', label: 'Expenses', ability: 'expenses.manage' },
            { to: '/accounts/expense-claims', label: 'Expense claims', ability: 'expenses.manage' },
          ],
        },
      ],
    },
    {
      id: 'monthly',
      title: 'Each week and month',
      steps: [
        {
          title: 'Follow up money owed',
          who: 'Accountant or coordinator',
          points: [
            'Receivables lists customers who owe you, oldest first (0–30, 31–60, 61–90, over 90 days).',
            'Open a customer to record a payment, send a reminder with a pay link, or show a UPI QR.',
          ],
          links: [{ to: '/accounts/receivables', label: 'Receivables', ability: 'accounts.view' }],
        },
        {
          title: 'Check your books',
          who: 'Accountant or admin',
          points: [
            'Accounts overview: office cash, bank & UPI, cash with technicians and what customers owe, without counting anything twice.',
            'Ledger: every account with a running balance, the trial balance and the day book. Cash ↔ bank moves money between them.',
            'Profit & loss: income less expenses for a period, compared with the one before. Salaries appear once a payroll is marked paid.',
            'Financial years: when a year is over, close it. It is locked, and the new year starts with the balances you confirm.',
            'Need a file for your auditor? Reports exports the registers to Excel or PDF.',
          ],
          links: [
            { to: '/accounts', label: 'Accounts overview', ability: 'accounts.view' },
            { to: '/accounts/ledger', label: 'Ledger', ability: 'accounts.view' },
            { to: '/accounts/profit-loss', label: 'Profit & loss', ability: 'accounts.view' },
            { to: '/accounts/financial-years', label: 'Financial years', ability: 'accounts.view' },
            { to: '/reports', label: 'Reports', ability: 'reports.view' },
          ],
        },
      ],
    },
  ],
  questions: [
    { q: 'Why is cash missing from office cash?', a: 'Money a technician collected stays under “cash with technicians” until it is handed over and counted in the daily register or cash close.' },
    { q: 'A technician’s count is different from what the app expected.', a: 'Enter what you actually counted and add a remark. The difference is kept on the close, so it can be settled later.' },
    { q: 'Can I change an entry on a day that’s closed?', a: 'No: closing the day locks the office’s entries. Someone allowed to reopen days can reopen it from the daily register.' },
    { q: 'Where do salaries show?', a: 'When a payroll is marked paid, each salary is recorded as an expense (Salaries & wages) on the pay date, so it appears in the register, ledger and profit & loss.' },
  ],
};
