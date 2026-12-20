import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, fonts, radius, shadow, spacing } from '../constants/theme';
import { useNow } from '../hooks/useNow';
import { formatClock } from '../lib/connection';
import { enableWarnings } from '../services/sharing';
import { useEmergencyStore } from '../store/emergencyStore';
import { useFeedStore } from '../store/feedStore';
import { useTripStore } from '../store/tripStore';
import { useZoneStore } from '../store/zoneStore';
import { Button } from './Button';
import { MessageBanner } from './MessageBanner';
import { PresenceNotice } from './PresenceNotice';

const EXTEND_WINDOW_MS = 30 * 60 * 1000;

/** Home screen: the "Share my trip" switch and whether dead-zone warnings can work. */
export function TripSection() {
  const { trip, busy, error, notice, endPending, sheetOpen, openSheet, end, extend, clearNotice } =
    useTripStore();
  const backgroundReady = useFeedStore((store) => store.backgroundReady);
  const warningsAvailable = useZoneStore((store) => store.available);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const now = useNow(15_000);
  const remaining = trip ? Date.parse(trip.expiresAt) - now : 0;

  const turnOnWarnings = async () => {
    if (permissionBlocked) {
      await Linking.openSettings();
      return;
    }
    setPermissionBlocked(!(await enableWarnings()));
  };

  return (
    <View style={styles.section}>
      <View style={styles.card}>
        <View style={styles.row}>
          <Ionicons name="navigate" size={20} color={colors.navy} />
          <View style={styles.text}>
            <Text style={styles.title}>Share my trip</Text>
            <Text style={styles.body}>
              {trip
                ? `Contacts can see your location until ${formatClock(trip.expiresAt, now)}.`
                : 'Let your contacts follow you without starting an SOS.'}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Share my trip"
            value={trip !== null}
            disabled={busy}
            onValueChange={(on) => {
              clearNotice();
              if (on) openSheet();
              else void end();
            }}
            trackColor={{ true: colors.success, false: colors.border }}
            thumbColor={colors.surface}
          />
        </View>
        {trip && remaining <= EXTEND_WINDOW_MS ? (
          <>
            <Text style={styles.body}>
              Sharing stops in {Math.max(1, Math.ceil(remaining / 60_000))} min.
            </Text>
            <Button title="Extend by 12 hours" variant="outline" onPress={() => void extend()} loading={busy} />
          </>
        ) : null}
        {trip && !backgroundReady ? (
          <MessageBanner
            tone="warning"
            message="Keep SheSafe open on screen. This phone did not allow sharing in the background."
          />
        ) : null}
        {error && !sheetOpen ? <MessageBanner message={error} /> : null}
        {notice ? <MessageBanner tone="info" message={notice} /> : null}
        {endPending ? (
          <MessageBanner
            tone="info"
            message="Ended on this phone. Your contacts will be told when you're back online."
          />
        ) : null}
      </View>
      {!warningsAvailable ? (
        <View style={styles.card}>
          <Text style={styles.title}>Dead-zone warnings are off</Text>
          <Text style={styles.body}>
            SheSafe needs location permission to warn you before you lose network.
          </Text>
          <Button
            title={permissionBlocked ? 'Open settings' : 'Allow location'}
            variant="outline"
            onPress={() => void turnOnWarnings()}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Home screen: trips that other people share. An SOS from the same person takes their place. */
export function SharedTrips() {
  const shared = useTripStore((store) => store.shared);
  const alerts = useEmergencyStore((store) => store.alerts);
  const inEmergency = new Set(
    alerts.filter((alert) => alert.status === 'active').map((alert) => alert.ownerId),
  );
  return shared
    .filter((trip) => !inEmergency.has(trip.ownerId))
    .map((trip) => (
      <Pressable
        key={trip.tripId}
        accessibilityRole="button"
        accessibilityLabel={`View ${trip.ownerName}'s trip`}
        onPress={() => router.push(`/trip/${trip.tripId}`)}
        style={[styles.card, styles.shared]}
      >
        <View style={styles.row}>
          <Ionicons name="navigate" size={18} color={colors.navy} />
          <Text style={[styles.title, styles.text]}>{trip.ownerName} is sharing a trip</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
        <PresenceNotice lastSeenAt={trip.lastSeenAt} lastLocationAt={trip.lastLocationAt} />
      </Pressable>
    ));
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  shared: { marginBottom: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700', fontFamily: fonts.bold, color: colors.navy },
  body: { fontSize: 12.5, lineHeight: 18, fontFamily: fonts.regular, color: colors.textMuted },
});
