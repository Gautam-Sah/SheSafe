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
import * as emergencyService from '../../src/services/emergency';
import { staticMapUrl } from '../../src/services/places';
import { getSocket, joinEmergencyRoom, leaveEmergencyRoom } from '../../src/services/socket';
import type {
  EmergencyOwner,
  EmergencyPresence,
  EmergencySession,
  LocationPoint,
} from '../../src/types';
import { useEmergencyStore } from '../../src/store/emergencyStore';
import { errorKind, getApiErrorMessage } from '../../src/utils/errors';

interface LiveLocationPayload {
  emergencyId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: string;
  status: string;
}

function formatTime(value: string | null): string {
  if (!value) return 'Not available';
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function EmergencyDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const emergencyId = typeof params.id === 'string' ? params.id : '';
  const [emergency, setEmergency] = useState<EmergencySession | null>(null);
  const [owner, setOwner] = useState<EmergencyOwner | null>(null);
  const [locations, setLocations] = useState<LocationPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!emergencyId) {
      setError('Missing emergency id');
      setLoading(false);
      return;
    }
    let active = true;

    const load = async () => {
      try {
        const [detail, history] = await Promise.all([
          emergencyService.fetchEmergency(emergencyId),
          emergencyService.fetchLocationHistory(emergencyId),
        ]);
        if (!active) return;
        setEmergency(detail.emergency);
        setOwner(detail.owner);
        setLocations(history);
        setError(null);
      } catch (loadError) {
        if (!active) return;
        // After a failed refresh, keep showing the last known location.
        if (errorKind(loadError) === 'gone') setEmergency(null);
        setError(getApiErrorMessage(loadError));
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    const poll = setInterval(() => void load(), 20_000);

    const socket = getSocket();
    const onLocation = (payload: LiveLocationPayload) => {
      if (payload.emergencyId !== emergencyId) return;
      setEmergency((current) =>
        current
          ? {
              ...current,
              lastLatitude: payload.latitude,
              lastLongitude: payload.longitude,
              lastLocationAt: payload.recordedAt,
            }
          : current,
      );
      setLocations((current) => {
        if (current.some((point) => point.recordedAt === payload.recordedAt)) return current;
        return [
          ...current,
          {
            _id: `${payload.emergencyId}-${payload.recordedAt}`,
            emergencySessionId: payload.emergencyId,
            latitude: payload.latitude,
            longitude: payload.longitude,
            accuracy: payload.accuracy,
            recordedAt: payload.recordedAt,
          },
        ].slice(-1000);
      });
    };
    const onPresence = ({ emergencyId: id, ...seen }: EmergencyPresence) => {
      if (id !== emergencyId) return;
      setEmergency((current) => (current ? { ...current, ...seen } : current));
    };
    const onResolved = (payload: { emergencyId: string; resolvedAt?: string | null }) => {
      if (payload.emergencyId !== emergencyId) return;
      setEmergency((current) =>
        current
          ? {
              ...current,
              status: 'resolved',
              resolvedAt: payload.resolvedAt ?? new Date().toISOString(),
            }
          : current,
      );
    };
    const onConnect = () => {
      void joinEmergencyRoom(emergencyId);
    };

    socket?.on('emergency:location-updated', onLocation);
    socket?.on('emergency:presence', onPresence);
    socket?.on('emergency:resolved', onResolved);
    socket?.on('connect', onConnect);
    void joinEmergencyRoom(emergencyId);

    return () => {
      active = false;
      clearInterval(poll);
      socket?.off('emergency:location-updated', onLocation);
      socket?.off('emergency:presence', onPresence);
      socket?.off('emergency:resolved', onResolved);
      socket?.off('connect', onConnect);
      // The owner opens this screen too, and must stay in the room of their own SOS.
      if (useEmergencyStore.getState().session?._id !== emergencyId) {
        leaveEmergencyRoom(emergencyId);
      }
    };
  }, [emergencyId]);

  if (loading) return <LoadingScreen />;

  if (!emergency) {
    return (
      <Screen>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            hitSlop={8}
            style={styles.backButton}
          >
            <Ionicons name="chevron-back" size={22} color={colors.navy} />
          </Pressable>
          <Text style={styles.headerTitle}>Live emergency</Text>
          <View style={styles.headerSpacer} />
        </View>
        <MessageBanner message={error ?? 'Emergency not found'} />
        <Button
          title="Go back"
          variant="outline"
          onPress={() => router.back()}
          style={styles.errorButton}
        />
      </Screen>
    );
  }

  const active = emergency.status === 'active';
  const hasLocation =
    emergency.lastLatitude !== null && emergency.lastLongitude !== null;
  const mapUri =
    hasLocation &&
    // Rounded to about 10 m, so that small GPS movements do not reload the map.
    staticMapUrl({
      latitude: Number(emergency.lastLatitude!.toFixed(4)),
      longitude: Number(emergency.lastLongitude!.toFixed(4)),
      zoom: 16,
    });

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          hitSlop={8}
          style={styles.backButton}
        >
          <Ionicons name="chevron-back" size={22} color={colors.navy} />
        </Pressable>
        <Text style={styles.headerTitle}>Live emergency</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={[styles.statusCard, active ? styles.statusActive : styles.statusResolved]}>
        <View style={styles.statusIcon}>
          <Ionicons
            name={active ? 'radio' : 'checkmark-circle'}
            size={22}
            color={colors.textOnDark}
          />
        </View>
        <View style={styles.statusText}>
          <Text style={styles.statusTitle}>
            {active ? 'Emergency active' : 'Emergency resolved'}
          </Text>
          <Text style={styles.statusBody}>
            Started {formatTime(emergency.startedAt)}
            {emergency.resolvedAt ? ` · Resolved ${formatTime(emergency.resolvedAt)}` : ''}
          </Text>
        </View>
      </View>

      {owner ? (
        <View style={styles.ownerCard}>
          <View style={styles.ownerAvatar}>
            <Text style={styles.ownerInitial}>{owner.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.ownerText}>
            <Text style={styles.ownerName}>{owner.name}</Text>
            <Text style={styles.ownerPhone}>{owner.phone}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Call ${owner.name}`}
            onPress={() => void Linking.openURL(`tel:${owner.phone}`)}
            style={styles.callButton}
          >
            <Ionicons name="call" size={18} color={colors.textOnDark} />
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Location</Text>
      <View style={styles.card}>
        {active ? (
          <PresenceNotice
            lastSeenAt={emergency.lastSeenAt}
            lastLocationAt={emergency.lastLocationAt}
          />
        ) : (
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Last location</Text>
            <Text style={styles.metaValue}>{formatTime(emergency.lastLocationAt)}</Text>
          </View>
        )}
        {mapUri ? (
          <>
            <StaticMap uri={mapUri} height={190} />
            <Text style={styles.coordinates}>
              {emergency.lastLatitude!.toFixed(5)}, {emergency.lastLongitude!.toFixed(5)}
            </Text>
            <Button
              title="Open in Google Maps"
              variant="outline"
              icon="navigate-outline"
              onPress={() =>
                void Linking.openURL(
                  `https://www.google.com/maps/dir/?api=1&destination=${emergency.lastLatitude},${emergency.lastLongitude}`,
                )
              }
            />
          </>
        ) : (
          <View style={styles.noLocation}>
            <Ionicons name="location-outline" size={22} color={colors.textMuted} />
            <Text style={styles.noLocationText}>
              No GPS location has been received for this emergency yet.
            </Text>
          </View>
        )}
        <Text style={styles.trackingNote}>
          {active
            ? 'Live updates arrive while both apps are connected. This is not a push notification.'
            : 'Location sharing has stopped because this emergency was resolved.'}
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Recent points</Text>
      <View style={styles.card}>
        {locations.length === 0 ? (
          <Text style={styles.noLocationText}>No location points recorded yet.</Text>
        ) : (
          locations
            .slice(-6)
            .reverse()
            .map((point, index) => (
              <View key={point._id}>
                {index > 0 ? <View style={styles.divider} /> : null}
                <View style={styles.pointRow}>
                  <Ionicons name="location" size={14} color={colors.red} />
                  <Text style={styles.pointCoords}>
                    {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}
                  </Text>
                  <Text style={styles.pointTime}>{formatTime(point.recordedAt)}</Text>
                </View>
              </View>
            ))
        )}
      </View>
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
  errorButton: { marginTop: spacing.lg },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  statusActive: { backgroundColor: '#B00020' },
  statusResolved: { backgroundColor: '#0B7A4B' },
  statusIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusText: { flex: 1, gap: 2 },
  statusTitle: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  statusBody: {
    fontSize: 12,
    color: 'rgba(248, 250, 255, 0.8)',
    fontFamily: fonts.regular,
  },
  ownerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.xl,
    ...shadow.card,
  },
  ownerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerInitial: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  ownerText: { flex: 1, gap: 1 },
  ownerName: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  ownerPhone: { fontSize: 12.5, color: colors.textMuted, fontFamily: fonts.regular },
  callButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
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
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  metaLabel: { fontSize: 12.5, color: colors.textMuted, fontFamily: fonts.regular },
  metaValue: {
    fontSize: 12.5,
    color: colors.navy,
    fontFamily: fonts.semibold,
    fontWeight: '600',
  },
  map: { width: '100%', height: 190, borderRadius: radius.md, backgroundColor: colors.border },
  coordinates: {
    fontSize: 12,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    textAlign: 'center',
  },
  noLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  trackingNote: {
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  pointRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pointCoords: {
    flex: 1,
    fontSize: 12.5,
    color: colors.navy,
    fontFamily: fonts.medium,
    fontWeight: '500',
  },
  pointTime: { fontSize: 11.5, color: colors.textMuted, fontFamily: fonts.regular },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
});
