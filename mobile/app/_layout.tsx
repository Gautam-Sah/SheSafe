import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FakeCallOverlay } from '../src/components/FakeCallOverlay';
import { useEmergencyStore } from '../src/store/emergencyStore';
import { LoadingScreen } from '../src/components/LoadingScreen';
import { colors } from '../src/constants/theme';
import { useAuthStore } from '../src/store/authStore';

export default function RootLayout() {
  const status = useAuthStore((state) => state.status);
  const hydrate = useAuthStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (status === 'authenticated') {
      void useEmergencyStore.getState().bootstrap();
    }
  }, [status]);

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
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
          <Stack.Protected guard={status === 'authenticated'}>
            <Stack.Screen name="(tabs)" />
          </Stack.Protected>
          <Stack.Protected guard={status !== 'authenticated'}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
        </Stack>
        <FakeCallOverlay />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
