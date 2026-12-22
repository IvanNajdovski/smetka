import type { IShopPrefs } from '@smetka/shared-types';
import { useState } from 'react';

import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';

// Shopping's saved prefs with the changes still being saved shown at once.
// Once the last save is answered only the saved ones count: a failed change
// goes back, and one made elsewhere (Home, the website) shows here.
export const useShopPrefs = () => {
  const settings = useUserSettings();
  const [unsaved, setUnsaved] = useState<{ owner: string; prefs: IShopPrefs }>();

  const pending = unsaved?.owner === settings.owner ? unsaved.prefs : undefined;

  /** only what changes; undefined clears one */
  const savePrefs = (change: IShopPrefs) => {
    if (!settings.ready) return;
    const { owner } = settings;
    setUnsaved((current) => ({ owner, prefs: current?.owner === owner ? { ...current.prefs, ...change } : change }));
    // called for the latest save only
    settings.update({ shop: change }, { onSettled: () => setUnsaved(undefined) });
  };

  return { settings, current: pending ? { ...settings.shop, ...pending } : settings.shop, savePrefs };
};
