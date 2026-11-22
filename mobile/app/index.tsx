import { Redirect } from 'expo-router';
import { LoadingScreen } from '../src/components/LoadingScreen';
import { useAuthStore } from '../src/store/authStore';

export default function Index() {
  const status = useAuthStore((state) => state.status);

  if (status === 'loading') return <LoadingScreen />;

  return (
    <Redirect href={status === 'authenticated' ? '/(tabs)' : '/(auth)/login'} />
  );
}
