import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { LoadingScreen } from '../../src/components/LoadingScreen';
import { MessageBanner } from '../../src/components/MessageBanner';
import { PresenceNotice } from '../../src/components/PresenceNotice';
import { Screen } from '../../src/components/Screen';
import { StaticMap } from '../../src/components/StaticMap';
import { colors, fonts, radius, shadow, spacing } from '../../src/constants/theme';
import { staticMapUrl } from '../../src/services/places';
import { fetchTrip } from '../../src/services/trips';
import { useTripStore } from '../../src/store/tripStore';
import type { Trip } from '../../src/types';
import { errorKind, getApiErrorMessage } from '../../src/utils/errors';

export default function TripScreen() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  // Live updates arrive in the store; the request below covers opening this screen directly.
  const live = useTripStore((store) => store.shared.find((item) => item.tripId === id));
  const [known, setKnown] = useState<Trip | null>(live ?? null);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    if (live) setKnown(live);
  }, [live]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const trip = await fetchTrip(id);
        if (!active) return;
        setKnown(trip);
        setError(null);
      } catch (loadError) {
        if (!active) return;
        if (errorKind(loadError) === 'gone') setEnded(true);
        else setError(getApiErrorMessage(loadError));
      }
    };
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id]);

  if (!known && !ended && !error) return <LoadingScreen />;

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Ionicons name="chevron-back" size={22} color={colors.navy} />
        </Pressable>
        <Text style={styles.headerTitle}>
          {known && !ended ? `${known.ownerName}'s trip` : 'Trip'}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {ended ? (
        <MessageBanner tone="info" message="This trip has ended. Its location is no longer shared." />
      ) : known ? (
        <View style={styles.card}>
          <PresenceNotice lastSeenAt={known.lastSeenAt} lastLocationAt={known.lastLocationAt} />
          <StaticMap
            uri={staticMapUrl({
              latitude: Number(known.lastLatitude.toFixed(4)),
              longitude: Number(known.lastLongitude.toFixed(4)),
              zoom: 16,
            })}
            height={220}
          />
          <Text style={styles.coordinates}>
            {known.lastLatitude.toFixed(5)}, {known.lastLongitude.toFixed(5)}
          </Text>
          <Button
            title="Open in Google Maps"
            variant="outline"
            icon="navigate-outline"
            onPress={() =>
              void Linking.openURL(
                `https://www.google.com/maps/dir/?api=1&destination=${known.lastLatitude},${known.lastLongitude}`,
              )
            }
          />
          <Button
            title={`Call ${known.ownerName}`}
            icon="call"
            onPress={() => void Linking.openURL(`tel:${known.ownerPhone}`)}
          />
        </View>
      ) : error ? (
        <MessageBanner message={error} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  headerSpacer: { width: 38 },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  coordinates: { fontSize: 12, color: colors.textMuted, fontFamily: fonts.regular },
});
