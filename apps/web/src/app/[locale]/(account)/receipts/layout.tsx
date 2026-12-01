import { notFound } from 'next/navigation';

import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';

// the Receipts pages: 404 while receipt scanning is off
const ReceiptsLayout = ({ children }: { children: React.ReactNode }) => {
  if (!RECEIPTS_ENABLED) notFound();
  return children;
};

export default ReceiptsLayout;
