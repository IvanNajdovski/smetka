import { SizeOptionSourceEnum, SizeReviewReasonEnum } from '@smetka/shared-types';

export const SIZE_REASON_LABELS: Record<SizeReviewReasonEnum, string> = {
  [SizeReviewReasonEnum.ValueDiffers]: 'the name states a different amount',
  [SizeReviewReasonEnum.UnitDiffers]: 'the name states a different unit',
  [SizeReviewReasonEnum.PackDiffers]: 'the name states a different pack count',
  [SizeReviewReasonEnum.TotalNotSplit]: 'the name states the pack total',
  [SizeReviewReasonEnum.PriceOutlier]: 'the price per kg / l / piece is far off the category’s typical one',
  [SizeReviewReasonEnum.NoteNoSize]: 'no size, but the name has a pack note like 24/1',
  [SizeReviewReasonEnum.Note]: 'the name still has a pack note like 24/1',
  [SizeReviewReasonEnum.LatinUnit]: 'the name writes the unit in Latin',
};

export const SIZE_SOURCE_LABELS: Record<SizeOptionSourceEnum, string> = {
  [SizeOptionSourceEnum.Stored]: 'stored now',
  [SizeOptionSourceEnum.Name]: 'from the name',
  [SizeOptionSourceEnum.Parser]: 'parser reading',
};

export const SIZE_UNITS: { unit: 'g' | 'ml' | 'count'; label: string }[] = [
  { unit: 'g', label: 'г' },
  { unit: 'ml', label: 'мл' },
  { unit: 'count', label: 'ком' },
];
