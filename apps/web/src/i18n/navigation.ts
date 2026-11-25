import { createNavigation } from 'next-intl/navigation';

import { routing } from './routing';

// locale-aware Link, redirect, usePathname, useRouter: use these instead of
// next/link and next/navigation's, so links keep the current language
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
