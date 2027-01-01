import type { HelpTopic } from '../helpTypes';

// Things every office user meets, whatever their job (English only).
export const start: HelpTopic = {
  id: 'start',
  title: 'Getting started',
  intro: 'Finding your way around: the menu, search, shortcuts and your own account.',
  sections: [
    {
      id: 'basics',
      title: 'Find your way',
      steps: [
        {
          title: 'Search and shortcut codes',
          who: 'Everyone',
          points: [
            'The search bar at the top finds a job, customer or invoice by CRM number, call ID, phone, serial number or customer ID.',
            'Every menu item has a short code beside it (J for Jobs, A2 for Daily register…). Type the code in the search bar and press Enter to jump there.',
          ],
          links: [{ to: '/dashboard', label: 'Dashboard', ability: 'dashboard.view' }],
        },
        {
          title: 'Quick actions and notifications',
          who: 'Everyone',
          points: [
            'The New button at the top starts common tasks from any page: a job, an enquiry, a counter bill or an expense.',
            'The bell shows notifications: new assignments, approvals waiting, leave decisions. Click one to open it.',
          ],
          links: [],
        },
        {
          title: 'Page tips',
          who: 'Everyone',
          points: ['With tutorial mode on (an admin switches it on in Settings → Preferences), each page shows a short tip about what it is for.'],
          links: [{ to: '/settings', label: 'Settings', ability: 'settings.manage' }],
        },
      ],
    },
    {
      id: 'account',
      title: 'Your account',
      steps: [
        {
          title: 'Punch in and out',
          who: 'Everyone',
          points: ['Use Punch in at the top when you start work and Punch out when you finish. Forgot? Use “Fix a punch” in My attendance & pay.'],
          links: [{ to: '/me', label: 'My attendance & pay', ability: 'self.service' }],
        },
        {
          title: 'Profile, password and language',
          who: 'Everyone',
          points: [
            'Open your name at the top right for your profile: change your details or password, and turn on two-step sign-in if offered.',
            'Change language switches the menus between English, Hindi and Malayalam.',
          ],
          links: [{ to: '/profile', label: 'Your profile' }],
        },
      ],
    },
  ],
  questions: [
    { q: 'I can’t see a menu item a colleague has.', a: 'Menus follow your role. Ask an admin to change your role or add an extra role on your employee record.' },
    { q: 'I forgot my password.', a: 'Use “Forgot password” on the sign-in page, or ask an admin to set a temporary one for you.' },
    { q: 'Why was I signed out on my own?', a: 'For safety, the web app signs you out after a while with no mouse or keyboard use (15 minutes unless your admin changed it). Sign in again and carry on. An admin can change the time, or turn it off, in Settings → Preferences → Sign-in safety. The mobile apps are not affected.' },
  ],
};
