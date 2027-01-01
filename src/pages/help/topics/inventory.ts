import type { HelpTopic } from '../helpTypes';

// Keep in step with the Inventory screens: whenever they change, change this too (English only).
export const inventory: HelpTopic = {
  id: 'inventory',
  title: 'Inventory',
  intro: 'Spare parts and consumables: what you have in each branch, what technicians are carrying, and every movement.',
  abilities: ['inventory.view'],
  sections: [
    {
      id: 'setup',
      title: 'Set up once',
      steps: [
        {
          title: 'Add your items',
          who: 'Admin or store keeper',
          points: [
            'On the Items tab press Add item. A quick form opens: code, name, type, unit, selling price (including GST), HSN code, GST rate and reorder level.',
            'Type decides how it is counted: Spare (counted in pieces), Consumable (gas, wire, chemicals…) or Common (an installation charge or similar: never counted in stock, usable on any job).',
            'Have a long list? Use Bulk import to load items from an Excel sheet.',
            'Reorder level: when a branch falls to this, the item shows as Low.',
          ],
          links: [{ to: '/inventory', label: 'Items', ability: 'inventory.view' }],
        },
        {
          title: 'Add your suppliers',
          who: 'Admin or store keeper',
          points: ['On the Suppliers tab, add who you buy from. You pick the supplier when you record stock coming in.'],
          links: [{ to: '/inventory?tab=suppliers', label: 'Suppliers', ability: 'inventory.manage' }],
        },
      ],
    },
    {
      id: 'daily',
      title: 'Day to day',
      steps: [
        {
          title: 'Record stock that arrives',
          who: 'Store keeper',
          points: [
            'Stock in records a purchase from a supplier into a branch. You can add several items in one go, with the invoice number and cost.',
            'The cost you enter keeps each branch’s average cost up to date, so stock value is right.',
          ],
          links: [{ to: '/inventory/stock-in', label: 'Stock in', ability: 'inventory.manage' }],
        },
        {
          title: 'Give parts to technicians',
          who: 'Store keeper or coordinator',
          points: [
            'Allocate parts to a technician: they leave the branch’s stock and show in the technician’s app, ready to add to a job.',
            'From an item’s page, Allocate to technician opens the same screen with the item already picked. The page also shows which technicians hold that item.',
            'Parts not used? Return them from the Technician parts tab or the item’s page: they go back into the branch’s stock.',
          ],
          links: [
            { to: '/inventory/allocate', label: 'Allocate parts', ability: 'inventory.manage' },
            { to: '/inventory?tab=technicians', label: 'Technician parts', ability: 'inventory.manage' },
          ],
        },
        {
          title: 'Parts used on jobs come off by themselves',
          who: 'Technicians',
          points: [
            'When a technician adds a part to a visit, stock goes down and the part is added to the customer’s bill. Nobody needs to deduct it by hand.',
            'Parts sold at the counter on a walk-in bill also come off the branch’s stock when the bill is saved.',
          ],
          links: [{ to: '/invoices/walk-in/new', label: 'New counter bill', ability: 'billing.walkin' }],
        },
        {
          title: 'Move or correct stock',
          who: 'Store keeper',
          points: [
            'Transfer moves stock from one branch to another: it comes off the first and is added to the second at the same time.',
            'Adjust corrects a count after breakage, loss or a stock-take. A reason is required and is kept in Movements.',
          ],
          links: [
            { to: '/inventory/transfer', label: 'Transfer', ability: 'inventory.manage' },
            { to: '/inventory/adjust', label: 'Adjust', ability: 'inventory.manage' },
          ],
        },
      ],
    },
    {
      id: 'check',
      title: 'Keep an eye on it',
      steps: [
        {
          title: 'Check stock and history',
          who: 'Admin or store keeper',
          points: [
            'Branch stock shows what each branch has, with Low next to anything at or below its reorder level.',
            'Click an item for its stock by branch, who is carrying it, and every movement.',
            'Movements lists every stock in, transfer, adjustment, allocation and use on a job, with who did it.',
          ],
          links: [
            { to: '/inventory?tab=stock', label: 'Branch stock', ability: 'inventory.view' },
            { to: '/inventory?tab=transactions', label: 'Movements', ability: 'inventory.manage' },
          ],
        },
      ],
    },
  ],
  questions: [
    { q: 'Can I delete an item?', a: 'Only if it was never stocked, moved, billed or quoted. Otherwise edit it and untick Active: it stops showing on new jobs and bills, and old records keep it.' },
    { q: 'The count in the system doesn’t match the shelf.', a: 'Use Adjust with the reason (stock-take, damage, loss). The change and the reason are kept in Movements.' },
    { q: 'A technician has parts left over.', a: 'Return them from the Technician parts tab, or from the item’s page under With technicians. They rejoin the branch’s stock.' },
    { q: 'What is a Common item?', a: 'Something charged but not counted, like an installation or service charge. Stock in, Transfer and Adjust don’t apply to it.' },
  ],
};
