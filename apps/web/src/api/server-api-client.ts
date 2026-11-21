import { ApiClient } from '@smetka/api-client';

import { DEFAULT_API_BASE_URL } from '@/utils/constants/api-client.constants';

// for server components (public pages rendered with their data, so crawlers
// and link previews see it): no session, public routes only. API_URL lets
// the server reach the API on an internal address in production.
export const serverApiClient = new ApiClient({
  baseUrl: process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_BASE_URL,
});
