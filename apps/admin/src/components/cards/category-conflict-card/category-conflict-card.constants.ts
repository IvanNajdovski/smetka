import { CategoryHintReasonEnum } from '@smetka/shared-types';

/** why align_gold_categories.py left the product for a person */
export const HINT_REASON_LABELS: Record<CategoryHintReasonEnum, string> = {
  [CategoryHintReasonEnum.ModelsDisagree]: 'the two models picked different categories',
  [CategoryHintReasonEnum.AgainstMajority]: 'the models went against most listings',
  [CategoryHintReasonEnum.SetWithoutSet]: 'the models picked a gift-set category, but no listing says set',
  [CategoryHintReasonEnum.Undecided]: 'the models gave no answer',
};
