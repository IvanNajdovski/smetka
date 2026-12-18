import { z } from 'zod';

const kind = z.enum(['available', 'cheaper', 'promotion', 'weekly']);
const locale = z.enum(['mk', 'en', 'sq']);
const cursor = z.string().regex(/^[1-9]\d{0,17}$/);

// GET /notifications
export const notificationPageQuerySchema = z.object({
  before: cursor.optional(),
  // A single type or a comma-separated selection, validated before querying.
  kind: z.string().max(64).refine((value) => {
    const types = value.split(',');
    return types.length <= kind.options.length && types.every((type) => kind.safeParse(type).success);
  }).optional(),
  unread: z.literal('1').optional(),
});
export type TNotificationPageQuery = z.infer<typeof notificationPageQuerySchema>;

// PATCH /notifications/read: one entry, or everything up to one
export const markNotificationsReadSchema = z.union([
  z.object({ id: cursor }).strict(),
  z.object({ through: cursor }).strict(),
]);
export type TMarkNotificationsReadInput = z.infer<typeof markNotificationsReadSchema>;

// PATCH /notifications/preferences
export const notificationPreferencesSchema = z
  .object({ locale, muted: z.array(kind).max(4), browserMuted: z.array(kind).max(4) })
  .strict();
export type TNotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;

// only the browsers' own push services: the API never posts to an address
// a visitor could choose
export const browserPushEndpointSchema = z
  .string()
  .url()
  .max(2048)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return false;
    return (
      ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname) ||
      /^(?:[a-z0-9-]+\.)+notify\.windows\.com$/.test(url.hostname)
    );
  });

// POST /notifications/subscribe: PushSubscription.toJSON() plus the language
export const browserSubscriptionSchema = z.object({
  endpoint: browserPushEndpointSchema,
  locale,
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{87}$/), auth: z.string().regex(/^[\w-]{22}$/) }),
});
export type TBrowserSubscriptionInput = z.infer<typeof browserSubscriptionSchema>;

// POST /notifications/status and /notifications/unsubscribe
export const browserEndpointSchema = z.object({ endpoint: browserPushEndpointSchema });
export type TBrowserEndpointInput = z.infer<typeof browserEndpointSchema>;

// PATCH /savings/rules/:id
export const productAlertRuleSchema = z
  .object({
    target: z.number().int().min(0).max(10000000).nullable(),
    store: z.string().uuid().nullable().optional(),
    chain: z.string().uuid().nullable(),
    weekly: z.boolean(),
    availability: z
      .object({ chain: z.string().uuid(), stores: z.array(z.string().uuid()).max(500), only: z.boolean() })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();
export type TProductAlertRuleInput = z.infer<typeof productAlertRuleSchema>;

// PATCH /savings/lists/:id
export const weeklySavingsSchema = z.object({ weekly: z.boolean() }).strict();
export type TWeeklySavingsInput = z.infer<typeof weeklySavingsSchema>;
