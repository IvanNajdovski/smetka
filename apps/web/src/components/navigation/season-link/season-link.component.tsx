'use client';

import { CloseButton } from '@headlessui/react';

import { Link } from '@/i18n/navigation';
import { useCollectionsQuery } from '@/api/queries/landing/landing.queries';
import { useLocalName } from '@/hooks/use-local-name/use-local-name.hook';

import { CollectionIcon } from '@/components/icons/collection-icon/collection-icon.component';

import type { ISeasonLinkProps } from './season-link.types';

// the header's seasonal link: the first collection in season that asks for
// one (Posno in a fast, New Year in December…), while it has products;
// nothing otherwise
export const SeasonLink = ({ className, asCloseButton = false }: ISeasonLinkProps) => {
  const localName = useLocalName();
  const { data } = useCollectionsQuery();
  const collection = data?.items.find((c) => c.active && c.header && c.total > 0);
  if (!collection) return null;
  const content = (
    <span className="flex items-center gap-1.5">
      <CollectionIcon slug={collection.slug} className="size-4 shrink-0" />
      {localName(collection.name)}
    </span>
  );
  return asCloseButton ? (
    <CloseButton as={Link} href={`/collections/${collection.slug}`} className={className}>
      {content}
    </CloseButton>
  ) : (
    <Link href={`/collections/${collection.slug}`} className={className}>
      {content}
    </Link>
  );
};
