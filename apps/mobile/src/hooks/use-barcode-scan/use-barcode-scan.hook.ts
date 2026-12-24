import { useRef, useState } from 'react';

import { useProductsInfiniteQuery } from '@/api/queries/landing/landing.queries';

// EAN-8, UPC-A, EAN-13 and ITF-14; the camera also reads other digits
const BARCODE_PATTERN = /^(?:\d{8}|\d{12,14})$/;

// The scanner's state: the first valid code is looked up and later reads are
// ignored until `rescan`. A code with exactly one product gives `scanned`;
// none or several leave `products` for a list.
export const useBarcodeScan = () => {
  const [code, setCode] = useState('');
  const [mergedInto, setMergedInto] = useState<string>();
  // the camera reports one code many times before the state changes
  const isLocked = useRef(false);
  const query = useProductsInfiniteQuery({ q: code }, !!code);

  const products = query.isPlaceholderData ? [] : (query.data?.pages.flatMap((page) => page.items) ?? []);
  const only = code && products.length === 1 && !query.hasNextPage ? products[0] : undefined;
  // merged since: the same screen goes on with the product it went to
  const scanned = only
    ? mergedInto
      ? { goldProductId: mergedInto, listed: undefined }
      : { goldProductId: only.goldProductId, listed: only }
    : undefined;

  const handleScan = (data: string) => {
    if (isLocked.current || !BARCODE_PATTERN.test(data)) return;
    isLocked.current = true;
    setCode(data);
  };
  const rescan = () => {
    isLocked.current = false;
    setMergedInto(undefined);
    setCode('');
  };

  return { code, query, products, scanned, handleScan, rescan, handleMerged: setMergedInto };
};
