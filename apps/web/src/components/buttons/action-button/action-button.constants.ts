import type { TActionButtonVariant } from './action-button.types';

export const ACTION_BUTTON_VARIANT_CLASSES: Record<TActionButtonVariant, string> = {
  approve: 'border border-teal/30 bg-teal/10 text-teal hover:bg-teal/20',
  reject: 'border border-danger/30 bg-danger/10 text-danger hover:bg-danger/20',
  neutral: 'border border-ink-2/20 bg-surface text-foreground hover:bg-ink-2/10',
};
