import { createNavigation } from 'next-intl/navigation';

import { routing } from './routing';

// next-intl's locale-aware navigation. Import from `@/i18n/navigation`, not
// from here: its Link prefetches on intent (components/navigation/intent-link).
export const { Link: BaseLink, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
