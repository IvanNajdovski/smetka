'use client';

import { useAssignCategoryMutation } from '@/api/queries/admin/admin.queries';

import { ActionButton } from '@/components/buttons/action-button/action-button.component';

import type { ICategorySuggestionCardProps } from './category-suggestion-card.types';

// "maybe belongs here" — a product NOT in this category, textually close
// (pg_trgm similarity) to one that IS. Never auto-applied: an admin
// accepts (assigns the category) or dismisses, same human-in-the-loop
// shape as merge-review's candidates.
export const CategorySuggestionCard = ({ suggestion, categoryId, onDismiss }: ICategorySuggestionCardProps) => {
  const assignMutation = useAssignCategoryMutation();

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-amber/30 bg-amber/10 px-3 py-2 text-sm">
      <div>
        <span className="font-medium text-foreground">{suggestion.product.canonicalName}</span>
        {suggestion.product.price != null ? (
          <span className="ml-2 text-xs font-medium text-teal">{suggestion.product.price} ден</span>
        ) : null}
        <span className="ml-2 text-xs text-slate">
          {Math.round(suggestion.score * 100)}% similar to &ldquo;{suggestion.matchedProduct.canonicalName}&rdquo;
        </span>
      </div>
      <div className="flex shrink-0 gap-2">
        <ActionButton
          variant="approve"
          onClick={() =>
            assignMutation.mutate(
              { productId: suggestion.product.id, categoryId },
              { onSuccess: onDismiss },
            )
          }
          loading={assignMutation.isPending}
        >
          Add
        </ActionButton>
        <ActionButton variant="neutral" onClick={onDismiss}>
          Dismiss
        </ActionButton>
      </div>
    </div>
  );
};
