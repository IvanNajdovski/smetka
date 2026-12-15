import type { TSocialNetwork } from '@/components/icons/social-icon/social-icon.types';
import { SITE_CONTACT_EMAIL, SITE_FACEBOOK_URL, SITE_INSTAGRAM_URL } from '@/utils/constants/site.constants';

export const FOOTER_CONTACT_EMAIL = SITE_CONTACT_EMAIL;

export const FOOTER_LINK_CLASS =
  // py-1 -my-1: a 28px tap target with the same spacing
  '-my-1 inline-block py-1 text-ink-2 transition-colors hover:text-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

export const FOOTER_SOCIAL_LINKS: { network: TSocialNetwork; href: string }[] = [
  { network: 'facebook', href: SITE_FACEBOOK_URL },
  { network: 'instagram', href: SITE_INSTAGRAM_URL },
];
