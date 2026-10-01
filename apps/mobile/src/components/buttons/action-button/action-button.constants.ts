import type { TActionButtonVariant } from './action-button.types';

// bordered/transparent for everything but the CTA, so it flips with the
// page background for free (see .claude/rules/theming.md)
export const ACTION_BUTTON_CONTAINER_CLASSES: Record<TActionButtonVariant, string> = {
  primary: 'bg-ink active:bg-ink-hover',
  secondary: 'border border-ink-2 active:opacity-70',
  danger: 'border border-danger active:opacity-70',
};

export const ACTION_BUTTON_LABEL_CLASSES: Record<TActionButtonVariant, string> = {
  primary: 'text-paper',
  secondary: 'text-foreground',
  danger: 'text-danger',
};
