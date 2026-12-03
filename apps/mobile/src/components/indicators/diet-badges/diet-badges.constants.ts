import type { TDietBadgeTone } from './diet-badges.types';

// bordered tones (mobile has no /opacity), same meaning as the site's colors
export const DIET_BADGE_CLASSES: Record<TDietBadgeTone, { container: string; text: string }> = {
  good: { container: 'border-teal bg-teal-soft', text: 'text-teal' },
  warn: { container: 'border-amber bg-amber-soft', text: 'text-amber' },
  neutral: { container: 'border-line', text: 'text-slate' },
};
