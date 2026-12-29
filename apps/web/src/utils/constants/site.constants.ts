// the public site's address, for canonical links, sitemap.xml and robots.txt
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

export const SITE_NAME = 'Сметка';

// who runs the site, as the privacy policy and terms name them (the data
// controller): a private person, by the owner's decision (2026-11-27)
export const SITE_OPERATOR: Record<string, string> = {
  mk: 'Иван Најдовски',
  en: 'Ivan Najdovski',
  sq: 'Ivan Najdovski',
};
export const SITE_CONTACT_EMAIL = 'contact@smetka.mk';

/** our own social profiles: the footer's links and the Organization's sameAs */
export const SITE_FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61597266784534';
export const SITE_INSTAGRAM_URL = 'https://www.instagram.com/smetka.mk/';
/** the Android app's store page (North Macedonia only); Google Play picks
 *  the visitor's language itself */
export const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=mk.smetka.app';

export const LEGAL_UPDATED = { Privacy: '2026-12-26', Terms: '2026-11-27' } as const;

/** the default social share card (1200x630: logo, name and slogan), served
 *  from public/; the layout's Open Graph image */
export const SHARE_IMAGE_PATH = '/og-image.png';
