import { ArrowTopRightOnSquareIcon, BuildingOffice2Icon } from '@heroicons/react/20/solid';

import { CompanyKindEnum } from '@smetka/shared-types';
import { useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { resolveAssetUrl } from '@/utils/helpers/asset-url.helpers';
import { logoPlateClass } from '@/utils/helpers/logo.helpers';
import { countryName } from '@/utils/helpers/country.helpers';

import type { IManufacturerCardProps } from './manufacturer-card.types';

// who makes or distributes a brand, on the brand and product pages: logo (or
// an icon), name, country, the description when one has been written, and the
// website; the name links to the company page. A distributor company (Adrijus
// behind "Zogi") is labelled "Distributor", the brand's MK distributor
// "Distributed in North Macedonia by". Below the description, up to
// CARD_BRAND_COUNT of the company's other brands (most products first), each
// linking to its brand page.
const CARD_BRAND_COUNT = 4;

export const ManufacturerCard = ({
  manufacturer,
  asDistributor = false,
  linked = true,
  currentBrandId,
  className = '',
}: IManufacturerCardProps) => {
  const t = useTranslations('Manufacturer');
  const localName = useLocalName();
  const locale = useLocale();
  const name = localName({ mk: manufacturer.name, en: manufacturer.nameEn });
  const description = manufacturer.description
    ? localName({ mk: manufacturer.descriptionMk || manufacturer.description, en: manufacturer.description, sq: manufacturer.descriptionSq })
    : undefined;
  const otherBrands = (manufacturer.brands ?? []).filter((b) => b.id !== currentBrandId).slice(0, CARD_BRAND_COUNT);
  return (
    <div className={`rounded-card border border-line bg-surface p-4 ${className}`}>
      <p className="text-xs font-medium tracking-wide text-slate uppercase">
        {t(asDistributor ? 'distributedInMk' : manufacturer.kind === CompanyKindEnum.Distributor ? 'distributedBy' : 'madeBy')}
      </p>
      <div className="mt-2 flex items-center gap-3">
        {manufacturer.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external and API-served images, no next/image loader
          <img
            src={resolveAssetUrl(manufacturer.logoUrl)}
            alt=""
            className={`size-10 shrink-0 rounded-control object-contain p-1 ${logoPlateClass(manufacturer.logoOnDark)}`}
          />
        ) : (
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-control bg-teal-soft text-teal">
            <BuildingOffice2Icon className="size-5" />
          </span>
        )}
        <div className="min-w-0">
          {linked ? (
            <Link
              href={`/companies/${manufacturer.id}`}
              className="block truncate font-semibold text-foreground hover:text-teal hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
            >
              {name}
            </Link>
          ) : (
            <p className="truncate font-semibold text-foreground">{name}</p>
          )}
          {manufacturer.country ? <p className="text-xs text-slate">{countryName(manufacturer.country, locale)}</p> : null}
        </div>
      </div>
      {description ? <p className="mt-3 text-sm leading-6 text-ink-2">{description}</p> : null}
      {otherBrands.length ? (
        <div className="mt-3">
          <p className="text-xs font-medium text-slate">{t(asDistributor ? 'otherDistributedBrands' : 'otherBrands')}</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {otherBrands.map((b) => (
              <li key={b.id}>
                <Link
                  href={`/brands/${b.id}`}
                  className="inline-flex rounded-chip border border-line px-2.5 py-0.5 text-xs font-medium text-ink-2 hover:border-teal hover:text-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
                >
                  {localName({ mk: b.name, en: b.nameEn })}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {manufacturer.websiteUrl ? (
        <a
          href={manufacturer.websiteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-teal hover:underline"
        >
          {t('website')}
          <ArrowTopRightOnSquareIcon aria-hidden className="size-3.5" />
        </a>
      ) : null}
    </div>
  );
};
