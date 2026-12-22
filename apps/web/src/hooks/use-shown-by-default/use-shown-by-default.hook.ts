import { useState } from 'react';

import { LocalStorageService } from '@/utils/services/local-storage.services';

// Something on screen until the visitor hides it, which this browser
// remembers under `storageKey`. Read on the first render: use it only for
// what the server's HTML never holds (it comes after a query).
export const useShownByDefault = (storageKey: string) => {
  const [isShown, setIsShown] = useState(() => LocalStorageService.get(storageKey) !== 'hidden');

  const toggle = () => {
    if (isShown) LocalStorageService.set(storageKey, 'hidden');
    else LocalStorageService.delete(storageKey);
    setIsShown(!isShown);
  };

  return { isShown, toggle };
};
