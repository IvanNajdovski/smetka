import type { IProductNutrition } from '@smetka/shared-types';

// the nutrition table's rows, in label order
export const NUTRITION_ROWS: { key: keyof IProductNutrition; label: string; unit: string; indent?: boolean }[] = [
  { key: 'energyKcal', label: 'Energy', unit: 'kcal' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'saturatedFat', label: 'of which saturates', unit: 'g', indent: true },
  { key: 'carbohydrates', label: 'Carbohydrates', unit: 'g' },
  { key: 'sugars', label: 'of which sugars', unit: 'g', indent: true },
  { key: 'fiber', label: 'Fibre', unit: 'g' },
  { key: 'proteins', label: 'Protein', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];
