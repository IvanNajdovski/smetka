import type { ICategorySuggestion } from '@smetka/shared-types';

export interface ICategorySuggestionCardProps {
  suggestion: ICategorySuggestion;
  categoryId: string;
  onDismiss: () => void;
}
