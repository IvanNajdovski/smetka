import type { IProductDietary } from '@smetka/shared-types';

import type { IDietBadge } from './diet-badges.types';

// apps/web's dietBadges, without the icons: only facts that are known; an
// unknown (null) flag shows nothing, never "no"
export const dietBadges = (d: IProductDietary): IDietBadge[] => {
  const out: IDietBadge[] = [];
  if (d.posno === 'strict') out.push({ key: 'posno', tone: 'good' });
  else if (d.posno === 'fish_oil') out.push({ key: 'posnoFishOil', tone: 'good' });
  if (d.isVegan) out.push({ key: 'vegan', tone: 'good' });
  else if (d.isVegetarian) out.push({ key: 'vegetarian', tone: 'good' });
  if (d.halalCertified) out.push({ key: 'halal', tone: 'good' });
  if (d.kosherCertified) out.push({ key: 'kosher', tone: 'good' });
  if (d.containsPork) out.push({ key: 'pork', tone: 'warn' });
  if (d.containsAlcohol) out.push({ key: 'alcohol', tone: 'warn' });
  if (d.novaGroup && d.novaGroup >= 1 && d.novaGroup <= 4) {
    out.push({ key: 'nova', values: { group: d.novaGroup }, tone: d.novaGroup === 4 ? 'warn' : 'neutral' });
  }
  if (d.nutriScore) {
    out.push({
      key: 'nutri',
      values: { score: d.nutriScore },
      tone: d.nutriScore <= 'B' ? 'good' : d.nutriScore >= 'D' ? 'warn' : 'neutral',
    });
  }
  return out;
};
