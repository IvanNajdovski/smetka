import type { IAdminNavGroup } from './admin-shell.types';

// the admin sections, grouped by what a person comes here to do
export const ADMIN_NAV_GROUPS: IAdminNavGroup[] = [
  {
    label: 'Review',
    items: [
      { href: '/admin/to-review', label: 'To review' },
    ],
  },
  {
    label: 'Data',
    items: [
      { href: '/admin/manufacturers', label: 'Manufacturers' },
      { href: '/admin/chains', label: 'Chains' },
      { href: '/admin/brands', label: 'Brands' },
      { href: '/admin/silver', label: 'Silver' },
      { href: '/admin/gold', label: 'Gold' },
    ],
  },
  {
    label: 'Pipeline',
    items: [{ href: '/admin/runs', label: 'Runs' }],
  },
];
