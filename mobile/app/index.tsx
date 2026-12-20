import { LoadingScreen } from '../src/components/LoadingScreen';
import { useAuthStore } from '../src/store/authStore';

export default function Index() {
  const status = useAuthStore((state) => state.status);

  if (status === 'loading') return <LoadingScreen />;

  return null;
}
