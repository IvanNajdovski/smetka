import type { TFormBannerTone } from './form-banner.types';

export const FORM_BANNER_CLASSES: Record<TFormBannerTone, { container: string; text: string }> = {
  error: { container: 'border-danger', text: 'text-danger' },
  warning: { container: 'border-amber', text: 'text-amber' },
  success: { container: 'border-teal', text: 'text-teal' },
};
