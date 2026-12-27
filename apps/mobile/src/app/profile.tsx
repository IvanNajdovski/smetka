import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { useUnreadNotificationsCount } from '@/api/queries/notifications/notifications.queries';
import { usePhoneSettings, useUserSettings } from '@/api/queries/user-settings/user-settings.queries';
import { ActionButton } from '@/components/buttons/action-button/action-button.component';
import { MapLink } from '@/components/home/map-link';
import { AccountAvatar } from '@/components/indicators/account-avatar/account-avatar.component';
import { AccountError } from '@/components/indicators/account-error/account-error.component';
import { LegalLinks } from '@/components/layouts/legal-links/legal-links.component';
import { ScreenShell } from '@/components/layouts/screen-shell/screen-shell.component';
import { SettingsGroup } from '@/components/layouts/settings-group/settings-group.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { useLocale } from '@/context/locale/useLocale.hook';
import { usePush } from '@/context/push/usePush.hook';
import { useThemeChoice } from '@/hooks/use-theme-choice/use-theme-choice.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { LANGUAGE_NAMES } from '@/utils/constants/settings.constants';
import { isPinPlace, savedShopPlace } from '@/utils/helpers/shop-place.helpers';

// Behind the header's account button, open to all: who is signed in (or how
// to), what the app remembers about the shopper, the ways to browse, and
// the app's settings.
const ProfileScreen = () => {
  const { isAuthenticated, isUserFailed, user, signOut } = useAuth();
  const { locale } = useLocale();
  const { isOn: isPushOn } = usePush();
  const unread = useUnreadNotificationsCount();
  const { options: themes, choice: theme } = useThemeChoice();
  const t = useTranslations();

  const { town: savedTown, shop, favourites, loaded, busy, error, retry, update } = useUserSettings();
  const place = savedShopPlace(shop, savedTown);
  const town = !loaded
    ? undefined
    : place && 'town' in place
      ? place.town
      : // nothing picked: the phone's position, the default
        t(isPinPlace(place) ? 'YourLocation.chosen' : 'YourLocation.current');

  // an account with nothing saved yet can take over what this phone has
  const canImport = isAuthenticated && loaded && !busy && !error && !place && !favourites.length;
  const { data: phone } = usePhoneSettings(canImport);
  // Favourites and town go in two saves, so a town that no longer has stores can't block the favourites.
  const importPhone = ({ town: phoneTown, favoriteChainIds }: { town: string | null; favoriteChainIds: string[] }) => {
    if (favoriteChainIds.length) update({ favoriteChainIds });
    if (phoneTown) update({ town: phoneTown });
  };

  return (
    <ScreenShell edges={['bottom']}>
      <ScrollView contentContainerClassName="gap-7 px-5 pb-8 pt-4">
        {isAuthenticated && user ? (
          <View className="flex-row items-center gap-4">
            <AccountAvatar size={56} />
            <View className="flex-1 items-start gap-1.5">
              <Text className="text-lg font-semibold text-foreground">{user.email}</Text>
              <Text
                className={`overflow-hidden rounded-chip px-2 py-0.5 text-xs font-medium ${user.emailVerified ? 'bg-teal-soft text-teal' : 'bg-amber-soft text-foreground'}`}
              >
                {t(user.emailVerified ? 'Me.emailConfirmed' : 'Me.emailNotConfirmed')}
              </Text>
            </View>
          </View>
        ) : isUserFailed ? (
          <AccountError />
        ) : (
          <View className="gap-4">
            <Text className="text-base text-slate">
              {t(RECEIPTS_ENABLED ? 'Me.signedOutText' : 'Me.signedOutListsText')}
            </Text>
            <ActionButton label={t('Me.signIn')} onPress={() => router.push('/login')} />
            <ActionButton label={t('Me.createAccount')} variant="secondary" onPress={() => router.push('/register')} />
          </View>
        )}

        <View className="gap-3">
          <SettingsGroup
            title={t('Me.shopping')}
            rows={[
              ...(isAuthenticated
                ? [
                    {
                      label: t('Notifications.title'),
                      badge: unread,
                      onPress: () => router.push('/notifications'),
                    },
                  ]
                : []),
              { label: t('Me.followed'), onPress: () => router.push('/followed') },
              {
                label: t('Today.favourites'),
                value: favourites.length ? String(favourites.length) : undefined,
                onPress: () => router.push('/settings/markets'),
              },
              { label: t('YourLocation.title'), value: town, onPress: () => router.push('/town') },
            ]}
          />
          {error ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={retry}>
              <Text accessibilityRole="alert" className="text-sm text-danger">
                {t('Me.settingsError')}
              </Text>
            </Pressable>
          ) : null}
          {canImport && phone && (phone.town || phone.favoriteChainIds.length > 0) ? (
            <Pressable accessibilityRole="button" onPress={() => importPhone(phone)} className="py-2">
              <Text className="font-medium text-teal">{t('Me.importPhone')}</Text>
            </Pressable>
          ) : null}
        </View>

        <MapLink>
          {({ isLoading, open }) => (
            <SettingsGroup
              title={t('Browse.title')}
              rows={[
                { label: t('Browse.deals'), onPress: () => router.push('/deals') },
                { label: t('Browse.brands'), onPress: () => router.push('/brands') },
                { label: t('Browse.chains'), onPress: () => router.push('/chains') },
                { label: t('Dashboard.map'), isLoading, onPress: open },
              ]}
            />
          )}
        </MapLink>

        <SettingsGroup
          title={t('Me.settings')}
          rows={[
            // always listed: signed out, it says what it needs; while the
            // account doesn't load it can't be opened (AccountError has "Try again")
            {
              label: t('Me.notificationsDevice'),
              ...(isAuthenticated
                ? {
                    value: t(isPushOn ? 'Me.notificationsOn' : 'Me.notificationsOff'),
                    onPress: () => router.push('/settings/notifications'),
                  }
                : isUserFailed
                  ? {}
                  : { value: t('Me.signIn'), onPress: () => router.push('/login') }),
            },
            {
              label: t('Me.language'),
              value: LANGUAGE_NAMES[locale],
              onPress: () => router.push('/settings/language'),
            },
            {
              label: t('Me.theme'),
              value: themes.find((option) => option.value === theme)?.label,
              onPress: () => router.push('/settings/theme'),
            },
          ]}
        />

        <LegalLinks />

        {isAuthenticated || isUserFailed ? (
          <ActionButton label={t('Me.signOut')} variant="secondary" onPress={() => void signOut()} />
        ) : null}
        {isAuthenticated ? (
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            onPress={() => router.push('/delete-account')}
            className="-mt-3 self-center py-2"
          >
            <Text className="text-sm text-slate">{t('Me.deleteAccount')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </ScreenShell>
  );
};

export default ProfileScreen;
