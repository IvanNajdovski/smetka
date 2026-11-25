import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';
import { ArrowRightIcon } from '@heroicons/react/20/solid';

import { HighlightProductList } from '@/components/lists/highlight-product-list/highlight-product-list.component';

import { highlightText } from './chain-highlight-list.helpers';
import type { IChainHighlightListProps } from './chain-highlight-list.types';

// a chain's highlight rows (the home hero's slide body and the chain page):
// the claim on the left, with "View all" to every product the chain sells in
// that department, and its products on a carousel of their own
export const ChainHighlightList = ({ highlights, chainSlug }: IChainHighlightListProps) => {
  const t = useTranslations('Highlight');
  const localName = useLocalName();
  return (
  <ul className="flex flex-col divide-y divide-line">
    {highlights.map((h) => {
      const text = highlightText(h, t, localName({ mk: h.departmentName, en: h.departmentNameEn, sq: h.departmentNameSq }));
      return (
        <li
          key={`${h.kind}-${h.departmentId}`}
          className="flex flex-col gap-4 py-6 first:pt-0 last:pb-0 md:flex-row md:items-start md:gap-6"
        >
          <div className="flex min-w-0 shrink-0 flex-col gap-1 md:w-56 md:pt-4">
            <div className="flex flex-col gap-1 border-l-2 border-teal pl-4">
              <p className="text-xs font-medium tracking-wide text-slate uppercase">{text.label}</p>
              <p className="text-2xl font-semibold text-foreground">{text.value}</p>
              {text.detail ? <p className="text-xs text-slate">{text.detail}</p> : null}
            </div>
            {h.products.length ? (
              <Link
                href={`/chains/${chainSlug}/${h.departmentId}`}
                className="mt-3 inline-flex w-fit items-center gap-1 rounded-chip border border-line bg-surface px-3 py-1.5 text-xs font-medium text-teal transition-colors hover:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal"
              >
                {t('viewAll')}
                <ArrowRightIcon aria-hidden className="size-3.5" />
              </Link>
            ) : null}
          </div>
          <HighlightProductList products={h.products} />
        </li>
      );
    })}
  </ul>
  );
};
