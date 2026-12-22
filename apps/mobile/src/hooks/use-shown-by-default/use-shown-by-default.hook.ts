import { useEffect, useState } from 'react';

import { StorageServices } from '@/utils/services/storage.services';

// Something on screen until the user hides it, which the phone remembers
// under `hiddenKey`
export const useShownByDefault = (hiddenKey: string) => {
  const [isShown, setIsShown] = useState(true);

  useEffect(() => {
    void StorageServices.get<boolean>(hiddenKey).then((isHidden) => {
      if (isHidden) setIsShown(false);
    });
  }, [hiddenKey]);

  const toggle = () => {
    void StorageServices.set(hiddenKey, isShown);
    setIsShown(!isShown);
  };

  return { isShown, toggle };
};
