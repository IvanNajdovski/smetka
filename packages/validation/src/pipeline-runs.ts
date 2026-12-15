import { z } from 'zod';

const flag = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

/** GET /admin/runs/{ingest,silver,gold}: a page of one run table */
export const pipelineRunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(30),
  offset: z.coerce.number().int().min(0).default(0),
  /** a chain slug: runs that touched it */
  chain: z
    .string()
    .regex(/^[a-z0-9_-]{1,40}$/)
    .optional(),
  /** runs that failed, were interrupted or stopped on quota (ingest: or a chain in it failed) */
  failedOnly: flag,
  /** ingest only */
  job: z.enum(['poll_daily', 'run_daily', 'run_daily_slow', 'run_rs_daily', 'manual']).optional(),
  /** ingest only: drop polls that found nothing and didn't fail */
  activeOnly: flag,
});

export type TPipelineRunsQuery = z.infer<typeof pipelineRunsQuerySchema>;
export type TPipelineRunsQueryInput = {
  limit?: number;
  offset?: number;
  chain?: string;
  failedOnly?: boolean;
  job?: string;
  activeOnly?: boolean;
};

const RUN_KINDS = ['ingest', 'silver', 'gold'] as const;

/** GET /admin/runs: the run tables in `kinds` (comma list; all when left
 *  out) as one list, newest first; `job` and `activeOnly` narrow the ingest
 *  runs only */
export const allRunsQuerySchema = pipelineRunsQuerySchema.extend({
  kinds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').filter(Boolean) : [...RUN_KINDS]))
    .pipe(z.array(z.enum(RUN_KINDS)).min(1)),
});

export type TAllRunsQuery = z.infer<typeof allRunsQuerySchema>;
export type TAllRunsQueryInput = TPipelineRunsQueryInput & { kinds?: string[] };

/** GET /admin/runs/day: one day's board, Skopje date (default today) */
export const runsDayQuerySchema = z.object({
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export type TRunsDayQuery = z.infer<typeof runsDayQuerySchema>;
