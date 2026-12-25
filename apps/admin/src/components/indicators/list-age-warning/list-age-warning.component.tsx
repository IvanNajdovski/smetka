import { ChainListIssueEnum } from '@smetka/shared-types';

import type { IListAgeWarningProps } from './list-age-warning.types';

const HINTS: Record<ChainListIssueEnum, string> = {
  [ChainListIssueEnum.SameList]: 'The import works, but the date printed on the chain’s own list hasn’t moved: the chain keeps publishing the same prices.',
  [ChainListIssueEnum.NoList]: 'No import has read a price list from this chain since. Its last prices are still shown.',
};

// a chain with nothing new for 3 days or more: "Same list since 9 Dec (16 days)"
export const ListAgeWarning = ({ warning }: IListAgeWarningProps) => {
  const day = new Date(`${warning.listDate}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return (
    <span title={HINTS[warning.issue]} className="inline-flex cursor-help rounded-chip bg-amber-soft px-2 py-0.5 text-xs font-medium text-foreground">
      {warning.issue === ChainListIssueEnum.SameList ? 'Same list since' : 'No list since'} {day} ({warning.days} days)
    </span>
  );
};
