'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

import type { IUrlQuerySyncProps } from './url-query-sync.types';

// Reports one query parameter of the address to its parent and renders
// nothing. It exists so a page can follow `?q=` without useSearchParams in
// the page itself: wrapped in its own <Suspense>, only this empty component
// waits for the browser, and the page around it still renders on the server.
export const UrlQuerySync = ({ param, onChange }: IUrlQuerySyncProps) => {
  const value = useSearchParams().get(param) ?? '';
  useEffect(() => {
    onChange(value);
  }, [value, onChange]);
  return null;
};
