import { GoldRunItemKindEnum } from '@smetka/shared-types';

export const GOLD_ITEMS_PAGE_SIZE = 50;

export const GOLD_KIND_FILTERS: { kind: GoldRunItemKindEnum | undefined; label: string }[] = [
  { kind: undefined, label: 'All' },
  { kind: GoldRunItemKindEnum.NewGold, label: 'New gold' },
  { kind: GoldRunItemKindEnum.Joined, label: 'Joined existing' },
  { kind: GoldRunItemKindEnum.Moved, label: 'Moved (merge/split)' },
];

export const GOLD_KIND_LABELS: Record<GoldRunItemKindEnum, { label: string; className: string }> = {
  [GoldRunItemKindEnum.NewGold]: { label: 'new gold', className: 'text-teal' },
  [GoldRunItemKindEnum.Joined]: { label: 'joined', className: 'text-foreground' },
  [GoldRunItemKindEnum.Moved]: { label: 'moved', className: 'text-amber' },
};
