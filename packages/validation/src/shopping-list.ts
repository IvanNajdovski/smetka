import { z } from 'zod';

/** the most lines a list holds, and lists a user keeps */
export const SHOPPING_LIST_MAX_LINES = 60;
export const SHOPPING_LISTS_MAX = 20;

export const shoppingListLineSchema = z.object({
  id: z.string().uuid(),
  qty: z.number().int().min(1).max(99),
  checked: z.boolean(),
  name: z.string().max(400),
  nameEn: z.string().max(400).optional(),
  imageUrl: z.string().max(512).optional(),
  addedAt: z.number().int().nonnegative(),
  department: z
    .object({
      id: z.string().uuid(),
      name: z.string().max(200),
      nameEn: z.string().max(200).optional(),
      nameSq: z.string().max(200).optional(),
    })
    .optional(),
});

// POST /shopping-lists: a new list, with lines given (a list moved from the
// browser) or, with fromFavourites, the user's followed products
export const createShoppingListSchema = z.object({
  name: z.string().trim().min(1).max(60),
  items: z.array(shoppingListLineSchema).max(SHOPPING_LIST_MAX_LINES).optional(),
  fromFavourites: z.boolean().optional(),
});

// PATCH /shopping-lists/:id: a new name and/or every line (written whole)
export const updateShoppingListSchema = z
  .object({
    expectedUpdatedAt: z.string().datetime().optional(),
    name: z.string().trim().min(1).max(60).optional(),
    items: z.array(shoppingListLineSchema).max(SHOPPING_LIST_MAX_LINES).optional(),
  })
  .refine((v) => v.name !== undefined || v.items !== undefined, { message: 'Nothing to change' });

export type TShoppingListLineInput = z.infer<typeof shoppingListLineSchema>;
export type TCreateShoppingListInput = z.infer<typeof createShoppingListSchema>;
export type TUpdateShoppingListInput = z.infer<typeof updateShoppingListSchema>;

/** a share link's code: 22 url-safe characters (16 random bytes) */
export const SHOPPING_LIST_SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;
