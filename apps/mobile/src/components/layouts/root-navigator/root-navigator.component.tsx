import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { ScreenLoader } from '@/components/indicators/screen-loader/screen-loader.component';
import { useAuth } from '@/context/auth/useAuth.hook';

// Auth gate: Stack.Protected removes the guarded routes entirely when the
// guard is false, and expo-router redirects to the first available screen,
// so signing in/out needs no manual navigation.
export const RootNavigator = () => {
  const { accessToken, isAuthenticated, isHydrated, isUserLoading } = useAuth();

  if (!isHydrated || (accessToken && isUserLoading)) {
    return <ScreenLoader />;
  }

  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="receipts/[id]" options={{ headerShown: true, title: 'Receipt', headerBackTitle: 'Back' }} />
          <Stack.Screen name="capture" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="login" />
          <Stack.Screen name="register" />
        </Stack.Protected>
      </Stack>
      <StatusBar style="auto" />
    </>
  );
};
