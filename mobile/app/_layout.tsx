import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ConnectionBanner } from '../src/components/ConnectionBanner';
import { FakeCallOverlay } from '../src/components/FakeCallOverlay';
import { TripSheet } from '../src/components/TripSheet';
import { ZoneWarning } from '../src/components/ZoneWarning';
import { useOpenedAlert } from '../src/hooks/useOpenedAlert';
import { startSharing } from '../src/services/sharing';
import { startNetworkMonitor } from '../src/store/networkStore';
import { LoadingScreen } from '../src/components/LoadingScreen';
import { colors } from '../src/constants/theme';
import { useAuthStore } from '../src/store/authStore';

export default function RootLayout() {
  const router = useRouter();
  const status = useAuthStore((state) => state.status);
  const hydrate = useAuthStore((state) => state.hydrate);

  useEffect(() => {
    void startNetworkMonitor();
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    return startSharing();
  }, [status]);

  useEffect(() => {
    if (status === 'loading') return;
    router.replace(status === 'authenticated' ? '/(tabs)' : '/(auth)/login');
  }, [router, status]);

  // After the redirect above, so that the alert opens on top of Home.
  useOpenedAlert(status === 'authenticated');

  if (status === 'loading') {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <LoadingScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <ConnectionBanner />
        <View style={{ flex: 1 }}>
          {/* A second provider, so screens do not add status bar space again below the banner. */}
          <SafeAreaProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            />
            {status === 'authenticated' ? (
              <>
                <ZoneWarning />
                <TripSheet />
              </>
            ) : null}
          </SafeAreaProvider>
        </View>
        <FakeCallOverlay />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
