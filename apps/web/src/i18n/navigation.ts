// locale-aware Link, redirect, usePathname, useRouter: use these instead of
// next/link and next/navigation's, so links keep the current language. Link
// prefetches a page only when a visitor shows intent to open it (see
// components/navigation/intent-link), not whenever it scrolls into view.
export { redirect, usePathname, useRouter, getPathname } from './navigation-base';
export { IntentLink as Link } from '@/components/navigation/intent-link/intent-link.component';
