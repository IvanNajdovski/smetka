import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';

import { INLINE_FADE, RIBBON_CLIP } from './brand-ribbon.constants';
import type { IBrandRibbonProps } from './brand-ribbon.types';

// brand logos (on light chips, so they read in both themes) drifting slowly
// left, each linking to its brand page. `band`: a tilted dark band with
// notched ends (all brands, bottom of the home page); `inline`: flat chips
// with faded ends (a chain's brands, in its hero slide). The logos are
// listed twice so the loop has no seam (the copy is hidden from screen
// readers); hover pauses it, and reduced motion stops it and lets the strip
// scroll instead.
export const BrandRibbon = ({ brands, label, className = 'mt-12', variant = 'band' }: IBrandRibbonProps) => {
  const t = useTranslations('Brands');
  const localName = useLocalName();
  if (!brands.length) return null;

  const inline = variant === 'inline';
  const chips = (copy: boolean) =>
    brands.map((brand) => {
      const name = localName({ mk: brand.name, en: brand.nameEn });
      return (
        <li key={`${copy ? 'copy-' : ''}${brand.id}`} className="shrink-0 pr-4" aria-hidden={copy || undefined}>
          <Link
            href={`/brands/${brand.id}`}
            tabIndex={copy ? -1 : undefined}
            className={`flex h-12 w-24 items-center justify-center rounded-control ${logoPlateClass(brand.logoOnDark)} px-3 py-2 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal ${inline ? 'border border-line' : ''}`}
            title={name}
          >
            {brand.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
              <img
                src={resolveAssetUrl(brand.logoUrl)}
                alt={copy ? '' : name}
                loading="lazy"
                draggable={false}
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <span className="truncate text-xs font-semibold text-ink">{name}</span>
            )}
          </Link>
        </li>
      );
    });

  const strip = (
    <ul className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none">
      {chips(false)}
      {chips(true)}
    </ul>
  );

  if (inline) {
    return (
      <section aria-label={label ?? t('onSmetka')} className={`group ${className}`}>
        <div className="overflow-hidden motion-reduce:overflow-x-auto" style={{ maskImage: INLINE_FADE }}>
          {strip}
        </div>
      </section>
    );
  }

  return (
    <section aria-label={label ?? t('onSmetka')} className={`group -rotate-1 ${className}`}>
      <div className="bg-ink py-3 shadow-xl shadow-ink/20" style={{ clipPath: RIBBON_CLIP }}>
        <div className="overflow-hidden px-6 motion-reduce:overflow-x-auto">{strip}</div>
      </div>
    </section>
  );
};
