import { useEffect, useState } from 'react';

import { GEMINI_CONSENT_STORAGE_KEY } from '@/utils/constants/storage.constants';
import { StorageServices } from '@/utils/services/storage.services';

// Whether receipt photos may go to Google's Gemini for reading. Off until the
// user turns it on; the phone remembers the choice.
export const useGeminiConsent = () => {
  const [isAllowed, setIsAllowedState] = useState(false);

  useEffect(() => {
    void StorageServices.get<boolean>(GEMINI_CONSENT_STORAGE_KEY).then((stored) => {
      if (stored === true) setIsAllowedState(true);
    });
  }, []);

  const setIsAllowed = (value: boolean) => {
    setIsAllowedState(value);
    void StorageServices.set(GEMINI_CONSENT_STORAGE_KEY, value);
  };

  return { isAllowed, setIsAllowed };
};
