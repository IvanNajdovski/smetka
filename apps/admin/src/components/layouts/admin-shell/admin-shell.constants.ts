import type { IAdminNavGroup } from './admin-shell.types';

// the admin sections, grouped by what a person comes here to do
export const ADMIN_NAV_GROUPS: IAdminNavGroup[] = [
  {
    label: 'Review',
    items: [
      { href: '/to-review', label: 'To review' },
      { href: '/reports', label: 'Reports' },
    ],
  },
  {
    label: 'Data',
    items: [
      { href: '/manufacturers', label: 'Manufacturers' },
      { href: '/chains', label: 'Chains' },
      { href: '/brands', label: 'Brands' },
      { href: '/silver', label: 'Silver' },
      { href: '/gold', label: 'Gold' },
      { href: '/collections', label: 'Collections' },
    ],
  },
  {
    label: 'Pipeline',
    items: [{ href: '/runs', label: 'Runs' }],
  },
  {
    label: 'People',
    items: [
      { href: '/users', label: 'Users' },
      { href: '/traffic', label: 'Traffic' },
    ],
  },
];
