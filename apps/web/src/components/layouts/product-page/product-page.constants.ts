import type { IProductNutrition } from '@smetka/shared-types';

// the nutrition table's rows, in label order (names: ProductPage.nutrient.<key>)
export const NUTRITION_ROWS: { key: keyof IProductNutrition; unit: string; indent?: boolean }[] = [
  { key: 'energyKcal', unit: 'kcal' },
  { key: 'fat', unit: 'g' },
  { key: 'saturatedFat', unit: 'g', indent: true },
  { key: 'carbohydrates', unit: 'g' },
  { key: 'sugars', unit: 'g', indent: true },
  { key: 'fiber', unit: 'g' },
  { key: 'proteins', unit: 'g' },
  { key: 'salt', unit: 'g' },
];
