import type { IGoldCategorySuggestion } from '@smetka/shared-types';

export interface ICategorySuggestionCardProps {
  suggestion: IGoldCategorySuggestion;
  categoryId: string;
  onDismiss: () => void;
}
