import { useTranslations } from 'next-intl';
import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useShopTownsQuery } from '@/api/queries/shop/shop.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';

export function ShoppingSettings() {
  const t = useTranslations('AccountSettings');
  const { settings, save } = useUserSettings();
  const towns = useShopTownsQuery(true);
  const directory = useChainDirectoryQuery();
  if (settings.isError || towns.isError || directory.isError) return <p role="alert">{t('settingsError')}</p>;
  if (!settings.data || !towns.data || !directory.data)
    return <div className="h-24 animate-pulse rounded-card bg-background" aria-busy />;
  const { town, favoriteChainIds } = settings.data;
  const chains = directory.data.chains.map(({ chain }) => chain);
  return (
    <fieldset disabled={save.isPending} className="grid gap-4 text-sm disabled:opacity-70">
      <label>
        {t('town')}
        <select
          className="mt-1 block w-full rounded-control border border-line bg-surface p-2"
          value={town ?? ''}
          onChange={(event) => save.mutate({ town: event.target.value || null })}
        >
          <option value="">{t('automatic')}</option>
          {town && !towns.data.some((item) => item.town === town) && <option>{town}</option>}
          {towns.data.map((item) => (
            <option key={item.town}>{item.town}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend className="font-medium">{t('favorites')}</legend>
        <div className="mt-2 grid max-h-56 grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-3">
          {chains.map(({ id, name }) => (
            <label key={id} className="flex cursor-pointer items-center gap-2 rounded-control p-2 has-checked:bg-teal-soft">
              <input
                type="checkbox"
                className="accent-teal"
                checked={favoriteChainIds.includes(id)}
                onChange={(event) => {
                  const next = favoriteChainIds.filter((other) => other !== id && chains.some((c) => c.id === other));
                  save.mutate({ favoriteChainIds: event.target.checked ? [...next, id] : next });
                }}
              />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      {save.isError && (
        <p role="alert" className="text-danger">
          {t('settingsError')}
        </p>
      )}
    </fieldset>
  );
}
