import type { TLinkButtonVariant } from './link-button.types';

export const LINK_BUTTON_VARIANT_CLASSES: Record<TLinkButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink-hover',
  secondary:
    'border border-ink-2/15 text-foreground hover:border-ink-2/30 hover:bg-foreground/[0.03]',
  ghost: 'text-foreground hover:text-teal',
};
