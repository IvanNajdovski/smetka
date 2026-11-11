import type { TActionButtonVariant } from './action-button.types';

export const ACTION_BUTTON_VARIANT_CLASSES: Record<TActionButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink-hover',
  approve: 'border border-teal/20 bg-teal-soft text-teal hover:border-teal/40',
  reject: 'border border-danger/20 bg-danger-soft text-danger hover:border-danger/40',
  neutral: 'border border-line bg-surface text-foreground hover:bg-ink-2/5',
};
