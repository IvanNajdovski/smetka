import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslations } from 'use-intl';

import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { useAuth } from '@/context/auth/useAuth.hook';
import { RECEIPTS_ENABLED } from '@/utils/constants/features.constants';
import { ThemeEnum } from '@/context/theme/Theme.context.types';
import { useTheme } from '@/context/theme/useTheme.hook';

// The tabs are open to everyone (accounts are optional). Stack.Protected
// removes the guarded routes entirely when the guard is false, and
// expo-router moves to the first available screen, so signing in/out needs
// no manual navigation: sign-in closes its modal, sign-out leaves a
// receipts screen. Receipts, spending and capture also need RECEIPTS_ENABLED.
export const RootNavigator = () => {
  const { accessToken, isAuthenticated, isHydrated, isUserLoading } = useAuth();
  const { theme } = useTheme();
  const t = useTranslations();

  if (!isHydrated || (accessToken && isUserLoading)) {
    return <ScreenLoader />;
  }

  // react-navigation's own light/dark palettes only theme the native chrome
  // (stack headers, the card behind a screen during transitions); every
  // screen paints its own bg-background, so app colors still come from
  // global.css's tokens
  return (
    <NavigationThemeProvider value={theme === ThemeEnum.Dark ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{ headerShown: false, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="products/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="scan" options={{ headerShown: true, title: t('Tabs.scan') }} />
        <Stack.Screen name="shop" options={{ headerShown: true, title: t('Shop.title') }} />
        <Stack.Screen name="deals" options={{ headerShown: true, title: t('Browse.deals') }} />
        <Stack.Screen name="brands/index" options={{ headerShown: true, title: t('Browse.brands') }} />
        <Stack.Screen name="brands/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="chains/index" options={{ headerShown: true, title: t('Browse.chains') }} />
        <Stack.Screen name="chains/[slug]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="collections/[slug]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="town" options={{ headerShown: true, title: t('Town.title') }} />
        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="followed" options={{ headerShown: true, title: t('Followed.title') }} />
        </Stack.Protected>
        {/* receipts are hidden for now (RECEIPTS_ENABLED): their routes don't exist while off */}
        <Stack.Protected guard={isAuthenticated && RECEIPTS_ENABLED}>
          <Stack.Screen name="receipts/index" options={{ headerShown: true, title: t('Receipts.title') }} />
          <Stack.Screen name="receipts/[id]" options={{ headerShown: true, title: t('Receipts.detailTitle') }} />
          <Stack.Screen name="spending" options={{ headerShown: true, title: t('Spending.title') }} />
          <Stack.Screen name="capture" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="login" options={{ presentation: 'modal' }} />
          <Stack.Screen name="register" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      <StatusBar style={theme === ThemeEnum.Dark ? 'light' : 'dark'} />
    </NavigationThemeProvider>
  );
};
