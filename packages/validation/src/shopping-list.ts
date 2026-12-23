import { z } from 'zod';

/** the most lines a list holds, and lists a user keeps */
export const SHOPPING_LIST_MAX_LINES = 60;
export const SHOPPING_LISTS_MAX = 20;

/** a line's quantity: whole pieces, or kilograms for a product sold by
 *  weight, to the gram (10 g at least) */
export const LINE_QTY_MIN = 0.01;
export const LINE_QTY_MAX = 99;
export const lineQtySchema = z
  .number()
  .min(LINE_QTY_MIN)
  .max(LINE_QTY_MAX)
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, { message: 'At most 3 decimals' });

export const shoppingListLineSchema = z.object({
  id: z.string().uuid(),
  qty: lineQtySchema,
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
const preferences = {
  icon: z.string().trim().min(1).max(32).nullable().optional(),
  accent: z.string().regex(/^#[a-fA-F0-9]{6}$/).nullable().optional(),
  budget: z.number().int().min(1).max(9999999).nullable().optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  forKids: z.boolean().optional(),
  preferredChainId: z.string().uuid().nullable().optional(),
};

export const createShoppingListSchema = z.object({
  ...preferences,
  name: z.string().trim().min(1).max(60),
  items: z.array(shoppingListLineSchema).max(SHOPPING_LIST_MAX_LINES).optional(),
  fromFavourites: z.boolean().optional(),
});

// PATCH /shopping-lists/:id: a new name and/or every line (written whole)
export const updateShoppingListSchema = z
  .object({
    ...preferences,
    expectedUpdatedAt: z.string().datetime().optional(),
    name: z.string().trim().min(1).max(60).optional(),
    items: z.array(shoppingListLineSchema).max(SHOPPING_LIST_MAX_LINES).optional(),
  })
  .refine((v) => Object.entries(v).some(([key, value]) => key !== 'expectedUpdatedAt' && value !== undefined), { message: 'Nothing to change' });

export type TShoppingListLineInput = z.infer<typeof shoppingListLineSchema>;
export type TCreateShoppingListInput = z.infer<typeof createShoppingListSchema>;
export type TUpdateShoppingListInput = z.infer<typeof updateShoppingListSchema>;

/** a share link's code: 22 url-safe characters (16 random bytes) */
export const SHOPPING_LIST_SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export const organizeListsSchema = z.object({
  mode: z.enum(['trip','merge','copy','move','finish','reopen','relist']),
  name: z.string().trim().min(1).max(60).optional(),
  sources: z.array(z.object({
    id: z.string().uuid(),
    lines: z.array(shoppingListLineSchema.pick({id:true,qty:true,checked:true,addedAt:true})).max(SHOPPING_LIST_MAX_LINES),
  })).max(SHOPPING_LISTS_MAX),
  selected: z.array(z.string().uuid()).min(1).max(SHOPPING_LIST_MAX_LINES).optional(),
  quantities: z.record(z.string().uuid(), lineQtySchema).optional(),
  archiveSources: z.boolean().optional(),
  destination: z.string().uuid().optional(),
  // a trip only: products added that no picked list has, the picked lists'
  // products left out of this trip (the lists keep them), and its budget
  extras: z.array(shoppingListLineSchema).max(SHOPPING_LIST_MAX_LINES).optional(),
  excluded: z.array(z.string().uuid()).max(SHOPPING_LIST_MAX_LINES).optional(),
  budget: z.number().int().min(1).max(9999999).nullable().optional(),
  // reopen (a finish's Undo): per source list, the lines that finish ticked
  ticked: z.record(z.string().uuid(), z.array(z.string().uuid()).max(SHOPPING_LIST_MAX_LINES)).optional(),
  // relist (a trip under way shops from other lists): every list it's for now
  listIds: z.array(z.string().uuid()).max(SHOPPING_LISTS_MAX).optional(),
}).refine(v=>new Set(v.sources.map(s=>s.id)).size===v.sources.length)
  .refine(v=>v.mode==='trip'||v.sources.length>=1)
  .refine(v=>v.mode==='trip'||(!v.extras&&!v.excluded&&v.budget===undefined))
  .refine(v=>v.mode==='finish' || v.mode==='reopen' || v.mode==='relist' || !!v.name || !!v.destination)
  .refine(v=>v.mode==='trip'||v.mode==='merge'||v.sources.length===1)
  .refine(v=>(v.mode==='relist')===!!v.listIds)
  .refine(v=>v.mode!=='move'&&v.mode!=='copy'||!!v.selected)
  .refine(v=>!v.destination||((v.mode==='copy'||v.mode==='move')&&v.destination!==v.sources[0].id));
export type TOrganizeListsInput=z.infer<typeof organizeListsSchema>;
