import { STEPS } from '@/pages/spares/sparesSteps';
import type { HelpTopic } from '../helpTypes';

// The steps come from the SAPRE screens themselves, so names and order never drift (English only).
export const spares: HelpTopic = {
  id: 'spares',
  title: 'SAPRE spare parts',
  intro: 'Lloyd spare parts from the bill to warranty return or out-of-warranty (OW) payment, in four steps.',
  abilities: ['spares.view'],
  sections: [
    {
      id: 'steps',
      title: 'The four steps',
      steps: STEPS.map((s) => ({
        title: s.title,
        who: s.who === 'all' ? 'Every new part' : s.who === 'warranty' ? 'Warranty parts' : 'OW parts',
        points: [s.does + '.'],
        links: [{ to: s.to, label: s.title, ability: 'spares.view' }],
      })),
    },
    {
      id: 'track',
      title: 'Keep track',
      steps: [
        {
          title: 'Register and reports',
          who: 'Office',
          points: [
            'The register lists every part with its step and status; the menu shows how many are waiting at each step.',
            'Reports and Excel export give the totals for Lloyd and your own records.',
          ],
          links: [
            { to: '/spares/register', label: 'Register', ability: 'spares.view' },
            { to: '/spares/reports', label: 'Reports', ability: 'spares.view' },
          ],
        },
      ],
    },
  ],
  questions: [],
};
