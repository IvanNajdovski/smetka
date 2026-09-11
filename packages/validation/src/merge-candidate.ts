import { z } from 'zod';

// A candidate can have more than 2 members, and not every member always
// belongs in the same merge (a "4 identical-text products" group can turn
// out to really be 2 distinct real products, 2 duplicates each) — the
// admin picks which subset of the candidate's members actually merge
// together via memberProductIds; anything left out is untouched, not
// deleted, and stays a separate product.
export const approveMergeCandidateSchema = z.object({
  keeperProductId: z.string().uuid(),
  memberProductIds: z.array(z.string().uuid()).min(2),
});
export type TApproveMergeCandidateInput = z.infer<
  typeof approveMergeCandidateSchema
>;
