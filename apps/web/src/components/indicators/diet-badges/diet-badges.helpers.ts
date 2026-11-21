import type { IProductDietary } from '@smetka/shared-types';

import type { IDietBadge } from './diet-badges.types';

const NOVA_LABELS: Record<number, string> = {
  1: 'Unprocessed',
  2: 'Processed ingredient',
  3: 'Processed',
  4: 'Ultra-processed',
};

// only facts that are known: an unknown (null) flag shows nothing, never "no"
export const dietBadges = (d: IProductDietary): IDietBadge[] => {
  const out: IDietBadge[] = [];
  if (d.posno === 'strict') {
    out.push({ key: 'posno', label: 'Posno', hint: 'No meat, fish, dairy, eggs or oil', tone: 'good', icon: 'leaf' });
  } else if (d.posno === 'fish_oil') {
    out.push({ key: 'posno', label: 'Posno (fish, oil)', hint: 'No meat, dairy or eggs', tone: 'good', icon: 'leaf' });
  }
  if (d.isVegan) out.push({ key: 'vegan', label: 'Vegan', hint: 'No animal ingredients', tone: 'good', icon: 'leaf' });
  else if (d.isVegetarian) out.push({ key: 'vegetarian', label: 'Vegetarian', hint: 'No meat or fish', tone: 'good', icon: 'leaf' });
  if (d.halalCertified) out.push({ key: 'halal', label: 'Halal', hint: 'Halal certified', tone: 'good', icon: 'badge' });
  if (d.kosherCertified) out.push({ key: 'kosher', label: 'Kosher', hint: 'Kosher certified', tone: 'good', icon: 'badge' });
  if (d.containsPork) out.push({ key: 'pork', label: 'Contains pork', hint: 'Has pork or pork products', tone: 'warn', icon: 'warn' });
  if (d.containsAlcohol) out.push({ key: 'alcohol', label: 'Contains alcohol', hint: 'Has alcohol', tone: 'warn', icon: 'warn' });
  if (d.novaGroup && NOVA_LABELS[d.novaGroup]) {
    out.push({
      key: 'nova',
      label: `NOVA ${d.novaGroup} · ${NOVA_LABELS[d.novaGroup]}`,
      hint: 'Processing level (NOVA): 1 unprocessed to 4 ultra-processed',
      tone: d.novaGroup === 4 ? 'warn' : 'neutral',
      icon: 'process',
    });
  }
  if (d.nutriScore) {
    out.push({
      key: 'nutri',
      label: `Nutri-Score ${d.nutriScore}`,
      hint: 'Nutri-Score: A healthiest to E least healthy',
      tone: d.nutriScore <= 'B' ? 'good' : d.nutriScore >= 'D' ? 'warn' : 'neutral',
      icon: 'score',
    });
  }
  return out;
};

const ALLERGEN_LABELS: Record<string, string> = {
  gluten: 'Gluten',
  milk: 'Milk',
  eggs: 'Eggs',
  peanuts: 'Peanuts',
  tree_nuts: 'Tree nuts',
  soy: 'Soy',
  fish: 'Fish',
  crustaceans: 'Crustaceans',
  molluscs: 'Molluscs',
  sesame: 'Sesame',
  celery: 'Celery',
  mustard: 'Mustard',
  sulphites: 'Sulphites',
  lupin: 'Lupin',
};

export const allergenLabel = (key: string): string => ALLERGEN_LABELS[key] ?? key.replace(/_/g, ' ');
