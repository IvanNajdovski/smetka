import type { IProductDietary } from '@smetka/shared-types';

import type { IDietBadge } from './diet-badges.types';

// only facts that are known: an unknown (null) flag shows nothing, never "no".
// Labels and hints are the Diet namespace's `<key>.label` / `<key>.hint`.
export const dietBadges = (d: IProductDietary): IDietBadge[] => {
  const out: IDietBadge[] = [];
  if (d.posno === 'strict') out.push({ key: 'posno', tone: 'good', icon: 'leaf' });
  else if (d.posno === 'fish_oil') out.push({ key: 'posnoFishOil', tone: 'good', icon: 'leaf' });
  if (d.isVegan) out.push({ key: 'vegan', tone: 'good', icon: 'leaf' });
  else if (d.isVegetarian) out.push({ key: 'vegetarian', tone: 'good', icon: 'leaf' });
  if (d.halalCertified) out.push({ key: 'halal', tone: 'good', icon: 'badge' });
  if (d.kosherCertified) out.push({ key: 'kosher', tone: 'good', icon: 'badge' });
  if (d.containsPork) out.push({ key: 'pork', tone: 'warn', icon: 'warn' });
  if (d.containsAlcohol) out.push({ key: 'alcohol', tone: 'warn', icon: 'warn' });
  if (d.novaGroup && d.novaGroup >= 1 && d.novaGroup <= 4) {
    out.push({ key: 'nova', values: { group: d.novaGroup }, tone: d.novaGroup === 4 ? 'warn' : 'neutral', icon: 'process' });
  }
  if (d.nutriScore) {
    out.push({
      key: 'nutri',
      values: { score: d.nutriScore },
      tone: d.nutriScore <= 'B' ? 'good' : d.nutriScore >= 'D' ? 'warn' : 'neutral',
      icon: 'score',
    });
  }
  return out;
};

/** the EU's 14 allergens, as keys of the Allergens namespace */
export const ALLERGEN_KEYS = [
  'gluten', 'milk', 'eggs', 'peanuts', 'tree_nuts', 'soy', 'fish',
  'crustaceans', 'molluscs', 'sesame', 'celery', 'mustard', 'sulphites', 'lupin',
] as const;
