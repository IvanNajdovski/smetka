import { notFound } from 'next/navigation';

import { ACCOUNTS_ENABLED } from '@/utils/constants/features.constants';

// log in, sign up and My products: 404 while accounts are off (release 1)
const AccountLayout = ({ children }: LayoutProps<'/[locale]'>) => {
  if (!ACCOUNTS_ENABLED) notFound();
  return children;
};

export default AccountLayout;
