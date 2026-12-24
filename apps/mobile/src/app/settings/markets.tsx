import { FlatList, Pressable, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useChainDirectoryQuery } from '@/api/queries/landing/landing.queries';
import { useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { AppIcon } from '@/components/icons/app-icon/app-icon.component';
import { AppIconEnum } from '@/components/icons/app-icon/app-icon.types';
import { ChainLogo } from '@/components/indicators/chain-logo/chain-logo.component';
import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { FormBanner } from '@/components/inputs/form-banner/form-banner.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';

// The favourite markets: shown first on Home and Search
const MarketsScreen = () => {
  const t = useTranslations();
  const chainsQuery = useChainDirectoryQuery();
  const { favourites, busy, error, loaded, retry, update } = useUserSettings();
  const isDisabled = busy || error || !loaded;

  const toggle = (id: string) =>
    update({
      favoriteChainIds: favourites.includes(id) ? favourites.filter((other) => other !== id) : [...favourites, id],
    });

  if (chainsQuery.isLoading) {
    return (
      <ScreenShell edges={['bottom']}>
        <ScreenLoader />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell edges={['bottom']}>
      <FlatList
        data={chainsQuery.data?.chains.map((row) => row.chain) ?? []}
        keyExtractor={(chain) => chain.id}
        extraData={favourites}
        contentContainerClassName="px-5 pb-6 pt-2"
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            <Text className="text-sm text-slate">{t('Today.pin')}</Text>
            {error || chainsQuery.isError ? (
              <>
                <FormBanner tone="error">{t(error ? 'Me.settingsError' : 'Me.marketsError')}</FormBanner>
                <ActionButton
                  variant="secondary"
                  label={t('Search.retry')}
                  onPress={() => (error ? retry() : void chainsQuery.refetch())}
                />
              </>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const isPicked = favourites.includes(item.id);
          return (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isPicked, disabled: isDisabled }}
              disabled={isDisabled}
              onPress={() => toggle(item.id)}
              className={`min-h-14 flex-row items-center gap-3 border-b border-line py-3 active:bg-surface ${isDisabled ? 'opacity-50' : ''}`}
            >
              <ChainLogo chain={item} size={28} />
              <Text className={`flex-1 text-base ${isPicked ? 'font-semibold text-teal' : 'text-foreground'}`}>
                {item.name}
              </Text>
              {isPicked ? <AppIcon name={AppIconEnum.Check} token="teal" size={20} /> : null}
            </Pressable>
          );
        }}
      />
    </ScreenShell>
  );
};

export default MarketsScreen;
