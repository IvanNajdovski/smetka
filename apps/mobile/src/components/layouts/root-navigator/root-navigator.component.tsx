import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useUnstableNativeVariable } from 'nativewind';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { HeaderActions } from '@/components/layouts/header-actions/header-actions.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';
import { useNotificationSync } from '@/hooks/use-notification-sync/use-notification-sync.hook';

// the map and the scanner on every page people shop or browse from; not on the
// scanner itself, the settings and the forms
const PAGE_HEADER = { headerShown: true, headerRight: () => <HeaderActions /> } as const;
const HEADER_TITLE = { fontFamily: 'Geist', fontWeight: '600', fontSize: 18 } as const;

// The tabs are open to everyone (accounts are optional). Stack.Protected
// removes the guarded routes entirely when the guard is false, and
// expo-router moves to the first available screen, so signing in/out needs
// no manual navigation: sign-in closes its modal, back on the screen it was
// opened from, sign-out leaves a
// receipts screen. Receipts, spending and capture also need RECEIPTS_ENABLED.
export const RootNavigator = () => {
  const { accessToken, isAuthenticated, isHydrated, isUserLoading } = useAuth();
  const { theme } = useTheme();
  const t = useTranslations();
  useNotificationSync();
  const background = useUnstableNativeVariable('--background');
  const foreground = useUnstableNativeVariable('--foreground');
  const line = useUnstableNativeVariable('--line');

  const isAccountLoading = Boolean(accessToken) && isUserLoading;
  const [isOpened, setIsOpened] = useState(false);
  if (isHydrated && !isAccountLoading && !isOpened) setIsOpened(true);
  // only before the first screen: after a sign-in the stack stays, under the
  // loader, or the screen it was started from would be forgotten
  if (!isOpened) return <ScreenLoader />;

  // react-navigation only themes the native chrome (stack headers, the card
  // behind a screen during transitions). It takes raw colors, so global.css's
  // are read here: the header is the page's color with a hairline, as the site's
  const base = theme === ThemeEnum.Dark ? DarkTheme : DefaultTheme;
  const chrome = {
    ...base,
    colors: {
      ...base.colors,
      ...(background ? { background: String(background), card: String(background) } : {}),
      ...(foreground ? { text: String(foreground), primary: String(foreground) } : {}),
      ...(line ? { border: String(line) } : {}),
    },
  };
  return (
    <NavigationThemeProvider value={chrome}>
      <Stack
        screenOptions={{ headerShown: false, headerBackButtonDisplayMode: 'minimal', headerTitleStyle: HEADER_TITLE }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="products/[id]" options={{ ...PAGE_HEADER, title: '' }} />
        <Stack.Screen name="scan" options={{ headerShown: true, title: t('Tabs.scan') }} />
        <Stack.Screen name="shop" options={{ ...PAGE_HEADER, title: t('Shop.title') }} />
        <Stack.Screen name="deals" options={{ ...PAGE_HEADER, title: t('Browse.deals') }} />
        <Stack.Screen name="brands/index" options={{ ...PAGE_HEADER, title: t('Browse.brands') }} />
        <Stack.Screen name="brands/[id]" options={{ ...PAGE_HEADER, title: '' }} />
        <Stack.Screen name="chains/index" options={{ ...PAGE_HEADER, title: t('Browse.chains') }} />
        <Stack.Screen name="chains/[slug]" options={{ ...PAGE_HEADER, title: '' }} />
        <Stack.Screen name="collections/[slug]" options={{ ...PAGE_HEADER, title: '' }} />
        <Stack.Screen name="town" options={{ headerShown: true, title: t('YourLocation.title') }} />
        <Stack.Screen name="followed" options={{ ...PAGE_HEADER, title: t('Followed.title') }} />
        <Stack.Screen name="profile" options={{ ...PAGE_HEADER, title: t('Me.title') }} />
        <Stack.Screen name="settings/language" options={{ headerShown: true, title: t('Me.language') }} />
        <Stack.Screen name="settings/theme" options={{ headerShown: true, title: t('Me.theme') }} />
        <Stack.Screen name="settings/markets" options={{ headerShown: true, title: t('Today.favourites') }} />
        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="notifications" options={{ ...PAGE_HEADER, title: t('Notifications.title') }} />
          <Stack.Screen
            name="settings/notifications"
            options={{ headerShown: true, title: t('Me.notificationsDevice') }}
          />
          <Stack.Screen
            name="delete-account"
            options={{ headerShown: true, title: t('AccountSettings.deleteTitle') }}
          />
        </Stack.Protected>
        {/* while RECEIPTS_ENABLED is off these routes don't exist (nor does the Receipts tab) */}
        <Stack.Protected guard={isAuthenticated && RECEIPTS_ENABLED}>
          <Stack.Screen name="receipts/[id]" options={{ ...PAGE_HEADER, title: t('Receipts.detailTitle') }} />
          <Stack.Screen name="spending" options={{ ...PAGE_HEADER, title: t('Spending.title') }} />
          <Stack.Screen name="capture" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!isAuthenticated && !isAccountLoading}>
          <Stack.Screen name="login" options={{ presentation: 'modal' }} />
          <Stack.Screen name="register" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      {isAccountLoading ? (
        <View className="absolute inset-0">
          <ScreenLoader />
        </View>
      ) : null}
      <StatusBar style={theme === ThemeEnum.Dark ? 'light' : 'dark'} />
    </NavigationThemeProvider>
  );
};
