import { BeakerIcon, CheckBadgeIcon, ExclamationTriangleIcon, StarIcon } from '@heroicons/react/20/solid';

import { useTranslations } from 'next-intl';

import { LeafIcon } from '@/components/icons/leaf-icon/leaf-icon.component';

import { dietBadges } from './diet-badges.helpers';
import type { IDietBadge, IDietBadgesProps, TDietTone } from './diet-badges.types';

const TONE_CLASS: Record<TDietTone, string> = {
  good: 'bg-teal-soft text-teal',
  warn: 'bg-amber-soft text-amber',
  neutral: 'border border-line text-ink-2',
};

const icon = (kind: IDietBadge['icon']) => {
  const cls = 'size-4 shrink-0';
  if (kind === 'leaf') return <LeafIcon className={cls} />;
  if (kind === 'badge') return <CheckBadgeIcon aria-hidden className={cls} />;
  if (kind === 'warn') return <ExclamationTriangleIcon aria-hidden className={cls} />;
  if (kind === 'process') return <BeakerIcon aria-hidden className={cls} />;
  return <StarIcon aria-hidden className={cls} />;
};

// the product page's diet facts as badges: posno, vegan/vegetarian, halal,
// kosher, pork, alcohol, NOVA, Nutri-Score; only the ones that are known
export const DietBadges = ({ dietary }: IDietBadgesProps) => {
  const t = useTranslations('Diet');
  const badges = dietBadges(dietary);
  if (!badges.length) return null;
  return (
    <ul aria-label={t('label')} className="flex flex-wrap gap-2">
      {badges.map((b) => (
        <li
          key={b.key}
          title={t(`${b.key}.hint`, b.values)}
          className={`inline-flex items-center gap-1.5 rounded-chip px-2.5 py-1 text-xs font-medium ${TONE_CLASS[b.tone]}`}
        >
          {icon(b.icon)}
          {t(`${b.key}.label`, b.values)}
        </li>
      ))}
    </ul>
  );
};
