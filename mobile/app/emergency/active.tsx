import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { FormModal } from '../../src/components/FormModal';
import { MessageBanner } from '../../src/components/MessageBanner';
import { Screen } from '../../src/components/Screen';
import { StaticMap } from '../../src/components/StaticMap';
import { colors, fonts, radius, shadow, spacing } from '../../src/constants/theme';
import { staticMapUrl } from '../../src/services/places';
import { useContactsStore } from '../../src/store/contactsStore';
import { useEmergencyStore } from '../../src/store/emergencyStore';
import { useFeedStore } from '../../src/store/feedStore';
import { useNetworkStore } from '../../src/store/networkStore';
import { useAuthStore } from '../../src/store/authStore';
import { getApiErrorMessage } from '../../src/utils/errors';

function formatElapsed(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatTime(value: string | null): string {
  if (!value) return 'Not available';
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function ActiveEmergencyScreen() {
  const session = useEmergencyStore((state) => state.session);
  const tracking = useEmergencyStore((state) => state.tracking);
  const backgroundReady = useFeedStore((state) => state.backgroundReady);
  const trackingError = useEmergencyStore((state) => state.trackingError);
  const error = useEmergencyStore((state) => state.error);
  const endPending = useEmergencyStore((state) => state.endPending);
  const online = useNetworkStore((state) => state.state === 'online');
  const resolving = useEmergencyStore((state) => state.resolving);
  const lastLocationAt = useEmergencyStore((state) => state.lastLocationAt);
  const startTracking = useEmergencyStore((state) => state.startTracking);
  const resolve = useEmergencyStore((state) => state.resolve);
  const clearResolved = useEmergencyStore((state) => state.clearResolved);
  const contacts = useContactsStore((state) => state.contacts);
  const loadContacts = useContactsStore((state) => state.load);
  const user = useAuthStore((state) => state.user);

  const [elapsed, setElapsed] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    if (!session || session.status !== 'active') return;
    const startedAt = new Date(session.startedAt).getTime();
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [session]);

  if (!session) {
    return (
      <Screen>
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Ionicons name="shield-checkmark-outline" size={36} color={colors.success} />
          </View>
          <Text style={styles.emptyTitle}>No active emergency</Text>
          <Text style={styles.emptyBody}>
            When you hold the SOS button, an emergency session and live location sharing start
            here.
          </Text>
          <Button title="Back to home" onPress={() => router.replace('/(tabs)')} />
        </View>
      </Screen>
    );
  }

  const resolved = session.status === 'resolved';
  const hasLocation = session.lastLatitude !== null && session.lastLongitude !== null;
  const mapUri =
    hasLocation &&
    // Rounded to about 10 m, so that small GPS movements do not reload the map.
    staticMapUrl({
      latitude: Number(session.lastLatitude!.toFixed(4)),
      longitude: Number(session.lastLongitude!.toFixed(4)),
      zoom: 15,
    });

  const handleResolve = async () => {
    setResolveError(null);
    try {
      await resolve();
      setConfirmOpen(false);
    } catch (resolveFailure) {
      setResolveError(getApiErrorMessage(resolveFailure));
    }
  };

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
        <Text style={styles.headerTitle}>Emergency</Text>
        <View style={styles.headerSpacer} />
      </View>

      {resolved ? (
        <MessageBanner
          tone={endPending ? 'info' : 'success'}
          message={
            endPending
              ? "Ended on this phone. Your contacts will be told when you're back online."
              : 'This emergency was resolved. Location sharing has stopped.'
          }
        />
      ) : null}
      {error ? <MessageBanner message={error} /> : null}

      <LinearGradient
        colors={resolved ? ['#0B4D3A', '#0BA360'] : ['#B00020', '#7A0016']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroIcon}>
          <Ionicons
            name={resolved ? 'checkmark-circle' : 'alert-circle'}
            size={28}
            color={colors.textOnDark}
          />
        </View>
        <View style={styles.heroText}>
          <Text style={styles.heroTitle}>
            {resolved ? 'Emergency resolved' : 'Emergency active'}
          </Text>
          <Text style={styles.heroBody}>
            {resolved
              ? 'Your emergency session is closed.'
              : `Started at ${formatTime(session.startedAt)} · ${formatElapsed(elapsed)}`}
          </Text>
        </View>
      </LinearGradient>

      <Text style={styles.sectionTitle}>Live location</Text>
      <View style={styles.card}>
        <View style={styles.statusRow}>
          <View
            style={[styles.statusDot, { backgroundColor: tracking && online && !resolved ? colors.success : colors.warning }]}
          />
          <Text style={styles.statusText}>
            {resolved
              ? 'Sharing stopped'
              : tracking
                ? online
                  ? 'Sharing every ~10 seconds'
                  : 'Saving locations to send later'
                : 'Location sharing is paused'}
          </Text>
          <Text style={styles.statusTime}>Last update {formatTime(lastLocationAt)}</Text>
        </View>

        {trackingError && !resolved ? (
          <MessageBanner tone="warning" message={trackingError} />
        ) : null}
        {tracking && !backgroundReady && !resolved ? (
          <MessageBanner
            tone="warning"
            message="Keep SheSafe open on screen. This phone did not allow sharing in the background."
          />
        ) : null}

        {mapUri ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open live location details"
            onPress={() => router.push(`/emergency/${session._id}`)}
            style={styles.mapPressable}
          >
            <StaticMap uri={mapUri} height={170} />
            <View style={styles.mapCaption}>
              <Ionicons name="location" size={14} color={colors.red} />
              <Text style={styles.mapCaptionText}>
                {session.lastLatitude!.toFixed(5)}, {session.lastLongitude!.toFixed(5)}
              </Text>
              <Text style={styles.mapLink}>Details</Text>
            </View>
          </Pressable>
        ) : (
          <View style={styles.noLocation}>
            <Ionicons name="location-outline" size={22} color={colors.textMuted} />
            <Text style={styles.noLocationText}>
              No GPS point has been received yet. Check that location services are enabled.
            </Text>
          </View>
        )}

        {!resolved && !tracking ? (
          <Button
            title="Retry location sharing"
            variant="outline"
            icon="locate-outline"
            onPress={() => void startTracking()}
          />
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Trusted contacts</Text>
      <View style={styles.card}>
        {contacts.length === 0 ? (
          <Text style={styles.contactEmpty}>
            No trusted contacts yet. Add contacts from the Contacts tab.
          </Text>
        ) : (
          contacts.map((contact, index) => (
            <View key={contact._id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.contactRow}>
                <View style={styles.priorityBadge}>
                  <Text style={styles.priorityText}>{contact.priority}</Text>
                </View>
                <View style={styles.contactText}>
                  <Text style={styles.contactName}>{contact.name}</Text>
                  <Text style={styles.contactPhone}>{contact.phone}</Text>
                </View>
              </View>
            </View>
          ))
        )}
        <Text style={styles.contactNote}>
          Connected contacts who are signed in to SheSafe with the same phone number receive the
          live alert. This app cannot push alerts to a closed app.
        </Text>
      </View>

      <View style={styles.ownerNote}>
        <Ionicons name="person-circle-outline" size={16} color={colors.textMuted} />
        <Text style={styles.ownerText}>
          Emergency for {user?.name ?? 'you'} · Do not close SheSafe while sharing location.
        </Text>
      </View>

      {resolved ? (
        <Button
          title="Back to home"
          icon="home-outline"
          onPress={() => {
            clearResolved();
            router.replace('/(tabs)');
          }}
        />
      ) : (
        <Button
          title="Resolve emergency"
          variant="outline"
          icon="checkmark-circle-outline"
          onPress={() => setConfirmOpen(true)}
        />
      )}

      <FormModal
        visible={confirmOpen}
        title="Resolve emergency?"
        subtitle="Location sharing stops immediately for everyone viewing this emergency."
        onClose={() => (resolving ? undefined : setConfirmOpen(false))}
      >
        {resolveError ? <MessageBanner message={resolveError} /> : null}
        <Text style={styles.confirmBody}>
          Only resolve if you are safe or the situation has ended. Your trusted contacts will see
          that the emergency is closed.
        </Text>
        <View style={styles.confirmActions}>
          <Button
            title="Keep active"
            variant="outline"
            onPress={() => setConfirmOpen(false)}
            disabled={resolving}
            style={styles.confirmButton}
          />
          <Button
            title="Resolve"
            onPress={() => void handleResolve()}
            loading={resolving}
            style={styles.confirmButton}
          />
        </View>
      </FormModal>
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
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.xl,
    ...shadow.card,
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { flex: 1, gap: 2 },
  heroTitle: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  heroBody: {
    fontSize: 13,
    color: 'rgba(248, 250, 255, 0.82)',
    fontFamily: fonts.regular,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
    marginBottom: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    marginBottom: spacing.xl,
    ...shadow.card,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  statusText: {
    fontSize: 13.5,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.navy,
  },
  statusTime: {
    marginLeft: 'auto',
    fontSize: 11.5,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  mapPressable: { overflow: 'hidden', borderRadius: radius.md },
  map: {
    width: '100%',
    height: 170,
    backgroundColor: colors.border,
  },
  mapCaption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingTop: spacing.sm,
  },
  mapCaptionText: {
    flex: 1,
    fontSize: 11.5,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  mapLink: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.red,
  },
  noLocation: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noLocationText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  priorityBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priorityText: {
    fontSize: 12.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.red,
  },
  contactText: { flex: 1, gap: 1 },
  contactName: {
    fontSize: 14,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.navy,
  },
  contactPhone: { fontSize: 12, color: colors.textMuted, fontFamily: fonts.regular },
  contactEmpty: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  contactNote: {
    fontSize: 11.5,
    lineHeight: 16.5,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
  ownerNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
  ownerText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  confirmBody: {
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.navyMuted,
    fontFamily: fonts.regular,
  },
  confirmActions: { flexDirection: 'row', gap: spacing.md },
  confirmButton: { flex: 1 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxl,
  },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 28,
    backgroundColor: colors.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  emptyBody: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.textMuted,
    fontFamily: fonts.regular,
    marginBottom: spacing.sm,
  },
});
