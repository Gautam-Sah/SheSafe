import {
  clearLastNotificationResponse,
  useLastNotificationResponse,
} from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';

/** Opens the SOS when its notification is tapped, also if that tap started the app. */
export function useOpenedAlert(signedIn: boolean): void {
  const router = useRouter();
  const response = useLastNotificationResponse();

  useEffect(() => {
    if (!signedIn || !response) return;
    const emergencyId = response.notification.request.content.data?.emergencyId;
    clearLastNotificationResponse();
    if (typeof emergencyId === 'string' && /^[a-f\d]{24}$/i.test(emergencyId)) {
      router.navigate(`/emergency/${emergencyId}`);
    }
  }, [response, router, signedIn]);
}
