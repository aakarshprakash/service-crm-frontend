import type { HelpStep, HelpTopic } from '../helpTypes';

// Keep in step with the Workforce screens: whenever they change, change this too (English only).

const SETUP: HelpStep[] = [
  {
    title: 'Add your employees',
    who: 'Admin',
    points: [
      'Press Add employee. Enter the name, phone number and role (technician, coordinator, accountant…).',
      'Someone who does two office jobs? Pick extra roles too. For a technician, pick the areas they cover.',
      'They get an invitation by email to set their password: technicians use the phone app, office staff the website.',
      'Their page opens next, ready for the details below.',
      'Later, open the person to change their role or mobile (Edit login & roles), reset a password, sign out a lost phone (Access & security), or stop them signing in (Deactivate).',
    ],
    links: [{ to: '/hr/employees', label: 'Employees', ability: 'payroll.manage' }],
  },
  {
    title: 'Make your shifts and working days',
    who: 'Admin',
    points: [
      'In Shifts, add each shift: start time, end time, a few minutes’ grace for late arrivals, and the working days (for example Monday to Saturday).',
      'Mark one shift as the default: anyone without a shift follows it.',
      'Add this year’s holidays, and your leave types (casual, sick…) with how many days each person gets in a year.',
    ],
    links: [{ to: '/hr/rules', label: 'Shifts, holidays & leave types', ability: 'settings.manage' }],
  },
  {
    title: 'Fill in each person’s job details and salary',
    who: 'Admin or HR',
    points: [
      'Open the person from Employees. On the Job card, press Edit: joining date, designation and their shift. If they work different days from their shift, choose “Different days for this person”.',
      'On the Salary tab: their monthly salary. Someone without a salary is left out of payroll.',
      'On the Bank & statutory card: bank account, PAN, UAN, so salaries can be paid by transfer.',
      'Owner or manager who never punches in? On the Job card, tick “Doesn’t punch in”: they are paid for every working day unless on leave.',
    ],
    links: [{ to: '/hr/employees', label: 'Employees', ability: 'payroll.manage' }],
  },
  {
    title: 'Set how the salary is split (optional)',
    who: 'Admin or accountant',
    points: [
      'Salary components break the monthly salary into parts on the payslip: basic, HRA, allowances, and deductions like PF or ESI.',
      'Skip this if you only need one salary figure.',
    ],
    links: [{ to: '/hr/salary-components', label: 'Salary components', ability: 'payroll.manage' }],
  },
  {
    title: 'Choose your attendance and pay rules',
    who: 'Admin',
    points: [
      'Late arrivals: for example, every 3 late days cut half a day’s pay.',
      'Short days: fewer hours than you set count as a half day or absent.',
      'Overtime: pay extra hours after the shift ends, at 1×, 1½× or 2×. Keep “Pay only approved overtime” on, so nothing is paid by mistake.',
      'Days off: allow or block punching in on Sundays and holidays. When blocked, you can still let technicians punch in for emergency jobs; what they work waits for your approval.',
      'Punch out anyone who forgot: closes the day at a set time. That day counts only up to shift end until the person fixes it.',
      'Every rule starts off. Rules that are off change nothing.',
    ],
    links: [{ to: '/hr/rules', label: 'Attendance & pay rules', ability: 'settings.manage' }],
  },
];

const DAILY: HelpStep[] = [
  {
    title: 'Staff punch in and out',
    who: 'Everyone',
    points: [
      'Technicians punch in from the phone app before starting a job; office staff use Punch in at the top of the website.',
      'The first punch in of the day is checked against the shift for late arrival; the last punch out decides the hours worked.',
    ],
    links: [{ to: '/me', label: 'My attendance & pay', ability: 'self.service' }],
  },
  {
    title: 'See who is in',
    who: 'Office',
    points: ['Today’s attendance shows who is on duty, late, on leave or not punched in yet. The register shows the whole month, with in and out times.'],
    links: [
      { to: '/hr', label: 'Today’s attendance', ability: 'hr.view' },
      { to: '/hr/attendance', label: 'Attendance register', ability: 'hr.view' },
    ],
  },
  {
    title: 'Fix wrong or missing punches',
    who: 'Staff ask, HR approves',
    points: [
      'Forgot to punch out, or punched at the wrong time? The person uses “Fix a punch” in My attendance & pay and enters the right times.',
      'HR approves or rejects it in Punch corrections. Approved times replace that day’s punches; the original punches are kept.',
      'A day marked with a violet dot in the register was closed by the automatic punch out and still needs a correction.',
      'HR can also set a whole day as present, half day or absent by clicking it in the register.',
    ],
    links: [
      { to: '/hr/corrections', label: 'Punch corrections', ability: 'hr.manage' },
      { to: '/hr/attendance', label: 'Attendance register', ability: 'hr.view' },
    ],
  },
  {
    title: 'Approve leave',
    who: 'Coordinator, admin or HR',
    points: ['Staff apply for leave from the app or the website. Approved leave shows in the register and is paid or unpaid by its leave type.'],
    links: [{ to: '/hr/leave', label: 'Leave requests', ability: 'leave.approve' }],
  },
];

const MONTHLY: HelpStep[] = [
  {
    title: 'Clear what is waiting',
    who: 'HR and accountant',
    points: [
      'Before payroll, approve or reject the month’s punch corrections and leave.',
      'In Overtime approval, approve the extra hours and day-off work that should be paid. “Approve all waiting” does the month in one go.',
    ],
    links: [
      { to: '/hr/corrections', label: 'Punch corrections', ability: 'hr.manage' },
      { to: '/hr/overtime', label: 'Overtime approval', ability: 'payroll.manage' },
      { to: '/hr/leave', label: 'Leave requests', ability: 'leave.approve' },
    ],
  },
  {
    title: 'Run payroll',
    who: 'Accountant, admin or HR',
    points: [
      'Once the month is over, press Run payroll and pick the month. A draft is made from attendance: absent days cut pay, and your late and overtime rules add their own lines.',
      'Open any payslip to check it, or add a bonus or deduction by hand.',
      'Changed attendance or approved more overtime? Press Recalculate. What you typed by hand stays.',
      'Salary advances are recovered from the payslip by their plan; you can change the amount on the payslip.',
    ],
    links: [
      { to: '/hr/payroll', label: 'Payroll', ability: 'payroll.manage' },
      { to: '/hr/salary-advances', label: 'Salary advances', ability: 'payroll.manage' },
    ],
  },
  {
    title: 'Finalize and pay',
    who: 'Accountant or admin',
    points: [
      'Finalize: payslips become visible to staff, and the month’s attendance is locked.',
      'Mark as paid: each net salary is recorded as an expense (Salaries & wages) on the pay date, so it shows in the books.',
      'Made a mistake? Undo payment, then Reopen the payroll to change it.',
    ],
    links: [{ to: '/hr/payroll', label: 'Payroll', ability: 'payroll.manage' }],
  },
];

const QUESTIONS: HelpTopic['questions'] = [
  {
    q: 'Why is someone’s salary much lower than expected?',
    a: 'Every working day without a punch counts as absent. Check the register for that person: if they forgot to punch, ask them to use “Fix a punch”. If they never punch (owner, manager), tick “Doesn’t punch in” on their employee page.',
  },
  {
    q: 'Someone is missing from payroll.',
    a: 'They have no monthly salary set. The draft lists them under “Not on this payroll”. Add the salary on their employee page, then press Recalculate.',
  },
  {
    q: 'A technician worked on Sunday. Will they be paid extra?',
    a: 'Only if overtime pay is on and you approve that day in Overtime approval. The Sunday itself is already paid as a weekly off.',
  },
  {
    q: 'Someone forgot to punch out and the app punched them out at night.',
    a: 'That day counts only up to the shift’s end and gets no overtime, so nobody is overpaid. They can send the real time with “Fix a punch”.',
  },
  {
    q: 'Does coming in early count as overtime?',
    a: 'No. Overtime is only time after the shift ends, or work on a weekly off or holiday.',
  },
];

export const workforce: HelpTopic = {
  id: 'workforce',
  title: 'Workforce',
  intro: 'How attendance becomes salary: what to set up once, what happens every day, and what to do each month.',
  abilities: ['hr.view', 'payroll.manage', 'settings.manage', 'leave.approve', 'hr.manage'],
  sections: [
    { id: 'setup', title: 'Set up once', steps: SETUP },
    { id: 'daily', title: 'Every day', steps: DAILY },
    { id: 'monthly', title: 'Every month', steps: MONTHLY },
  ],
  questions: QUESTIONS,
};
