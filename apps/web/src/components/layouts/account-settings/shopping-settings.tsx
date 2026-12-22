import { useTranslations } from 'next-intl';

import { MultiSelect } from '@/components/inputs/multi-select/multi-select.component';
import { useShopChains } from '@/hooks/use-shop-chains/use-shop-chains.hook';

// Account settings' shopping preferences: the favourite chains, one field
// ("All chains" when none is picked). No town: /shop starts from the
// visitor's location or a dropped pin.
export function ShoppingSettings() {
  const t = useTranslations('AccountSettings');
  const ts = useTranslations('Shop');
  const shopChains = useShopChains();
  if (!shopChains.isReady && !shopChains.isError) return <div className="h-10 animate-pulse rounded-card bg-background" aria-busy />;
  return (
    <div className="grid gap-2 text-sm">
      <span className="font-medium">{t('favorites')}</span>
      <MultiSelect
        label={t('favorites')}
        allLabel={ts('allChains')}
        options={shopChains.chains.map((c) => ({ value: c.id, label: c.name }))}
        value={shopChains.ids}
        onChange={shopChains.setIds}
      />
      {shopChains.isError && (
        <p role="alert" className="text-danger">
          {t('settingsError')}
        </p>
      )}
    </div>
  );
}
