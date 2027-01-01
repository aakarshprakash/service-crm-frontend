import type { HelpTopic } from '../helpTypes';

// Keep in step with the Jobs, Enquiries, Customers, Estimates and Invoices screens (English only).
export const service: HelpTopic = {
  id: 'service',
  title: 'Jobs & customers',
  intro: 'From a customer’s call to a closed, paid job: enquiries, jobs, technicians, estimates and invoices.',
  abilities: ['jobs.view', 'customers.view', 'enquiries.view', 'estimates.view', 'invoices.view'],
  sections: [
    {
      id: 'setup',
      title: 'Set up once',
      steps: [
        {
          title: 'Fill in your lists',
          who: 'Admin',
          points: [
            'In Settings → Master data add your complaint types, products and brands, and branches.',
            'In Settings → Message templates, check the wording of the SMS / WhatsApp messages customers get (if messages are switched on).',
          ],
          links: [{ to: '/settings', label: 'Settings', ability: 'settings.manage' }],
        },
        {
          title: 'Say which technician covers which area',
          who: 'Admin or coordinator',
          points: [
            'Service locations link PIN codes to areas and technicians. A new job’s location is filled in from the customer’s PIN code.',
            'With Auto-assign, the job goes to the least busy technician who covers that location.',
          ],
          links: [{ to: '/service-locations', label: 'Service locations', ability: 'jobs.view' }],
        },
      ],
    },
    {
      id: 'daily',
      title: 'Every day',
      steps: [
        {
          title: 'Log the call',
          who: 'Coordinator',
          points: [
            'Just asking a question or wants a price? Log it as an enquiry with a follow-up date; Due today and Overdue show who to call back. Then book a job or make an estimate from it.',
            'A complaint to attend? Press New job: search the customer by name or phone (or add them), pick the product, and describe the problem. The customer is sent a confirmation.',
          ],
          links: [
            { to: '/enquiries', label: 'Enquiries', ability: 'enquiries.view' },
            { to: '/jobs/new', label: 'New job', ability: 'jobs.manage' },
          ],
        },
        {
          title: 'Assign and follow the job',
          who: 'Coordinator',
          points: [
            'Assign a technician on the job (they get a notification and the customer is told who is coming), or leave it unassigned for later.',
            'Jobs move Open → In progress → Completed, or Pending when a part or another visit is needed. Switch between List, Board and Calendar views.',
            'Reschedule moves the visit; Follow-up call opens a linked job for the same product; Cancel closes it for good.',
          ],
          links: [{ to: '/jobs', label: 'Jobs', ability: 'jobs.view' }],
        },
        {
          title: 'Decide technicians’ requests',
          who: 'Admin or coordinator',
          points: ['When a technician asks to cancel a job, or to go back to one left pending, it waits in Approvals. The menu badge shows how many are waiting.'],
          links: [{ to: '/approvals', label: 'Approvals', ability: 'dashboard.view' }],
        },
        {
          title: 'The visit is done',
          who: 'Technician',
          points: [
            'The technician starts the service on site, adds parts and photos, and completes the visit with the charges and what the customer paid.',
            'The invoice is made by itself and sent to the customer. Anything unpaid can be collected later from the invoice.',
          ],
          links: [{ to: '/invoices', label: 'Invoices', ability: 'invoices.view' }],
        },
      ],
    },
    {
      id: 'more',
      title: 'Estimates and customers',
      steps: [
        {
          title: 'Send an estimate',
          who: 'Coordinator',
          points: [
            'Make an estimate with the parts and service lines, then Send it on WhatsApp or as a link. Sending a draft marks it sent.',
            'Record the customer’s answer with Approved or Rejected. From an approved estimate you can create a job for that customer.',
          ],
          links: [{ to: '/estimates', label: 'Estimates', ability: 'estimates.view' }],
        },
        {
          title: 'Look after customer records',
          who: 'Office',
          points: [
            'Each customer has their products (serial, purchase date, warranty) and every job done for them.',
            'Add product registers an appliance; jobs are logged against a product so the technician sees its model and warranty.',
          ],
          links: [{ to: '/customers', label: 'Customers', ability: 'customers.view' }],
        },
      ],
    },
  ],
  questions: [
    { q: 'The customer didn’t get a message.', a: 'SMS / WhatsApp must be switched on in Settings, and the customer needs a valid mobile number.' },
    { q: 'A job is stuck in Pending.', a: 'Pending means the last visit ended waiting for a part or another visit. Reschedule it once the part is ready; the technician can then start a new visit.' },
    { q: 'How do I move a job to another technician?', a: 'Open the job and use Reassign. Both technicians are notified. To leave it with nobody, press Unassign.' },
  ],
};
