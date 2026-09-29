import { CategoryReviewKindEnum } from '@smetka/shared-types';

// Reviewer-facing names for each kind, in queue order (most important first).
export const CATEGORY_REVIEW_KIND_LABELS: Record<CategoryReviewKindEnum, string> = {
  [CategoryReviewKindEnum.FoodNonFood]: 'Food ↔ non-food',
  [CategoryReviewKindEnum.Department]: 'Different department',
  [CategoryReviewKindEnum.Subcategory]: 'Same department',
};

export const CATEGORY_REVIEW_KIND_HINTS: Record<CategoryReviewKindEnum, string> = {
  [CategoryReviewKindEnum.FoodNonFood]: 'Decides whether the product is price-compared at all.',
  [CategoryReviewKindEnum.Department]: 'Changes which products it is compared with.',
  [CategoryReviewKindEnum.Subcategory]: 'Only the subcategory changes — low stakes.',
};
