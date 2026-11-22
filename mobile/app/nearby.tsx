import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button } from '../src/components/Button';
import { MessageBanner } from '../src/components/MessageBanner';
import { Screen } from '../src/components/Screen';
import { StaticMap } from '../src/components/StaticMap';
import { colors, fonts, radius, shadow, spacing } from '../src/constants/theme';
import {
  fetchNearbyFacilities,
  staticMapUrl,
  type FacilityType,
} from '../src/services/places';
import type { NearbyFacility } from '../src/types';
import { getApiErrorMessage } from '../src/utils/errors';

function formatDistance(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export default function NearbyScreen() {
  const [type, setType] = useState<FacilityType>('police');
  const [coordinate, setCoordinate] = useState<{ latitude: number; longitude: number } | null>(
    null,
  );
  const [results, setResults] = useState<NearbyFacility[]>([]);
  const [loadingLocation, setLoadingLocation] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(async () => {
    setLoadingLocation(true);
    setError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setError('Location permission is required to find nearby emergency facilities.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoordinate({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
    } catch {
      setError('Could not get your current location. Check that GPS is enabled and try again.');
    } finally {
      setLoadingLocation(false);
    }
  }, []);

  useEffect(() => {
    void locate();
  }, [locate]);

  const loadFacilities = useCallback(async () => {
    if (!coordinate) return;
    setLoading(true);
    setError(null);
    try {
      const facilities = await fetchNearbyFacilities(
        type,
        coordinate.latitude,
        coordinate.longitude,
      );
      setResults(facilities);
    } catch (loadError) {
      setError(getApiErrorMessage(loadError));
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [coordinate, type]);

  useEffect(() => {
    void loadFacilities();
  }, [loadFacilities]);

  const mapUri =
    coordinate &&
    staticMapUrl({
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      zoom: 14,
      points: results.map((facility) => ({
        latitude: facility.latitude,
        longitude: facility.longitude,
      })),
    });

  const navigate = (facility: NearbyFacility) => {
    void Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${facility.latitude},${facility.longitude}`,
    );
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
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.navy} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle}>Nearby help</Text>
          <Text style={styles.headerSubtitle}>Police stations and hospitals around you</Text>
        </View>
      </View>

      <View style={styles.segmented}>
        {(
          [
            { id: 'police' as const, label: 'Police', icon: 'shield-outline' as const },
            { id: 'hospital' as const, label: 'Hospitals', icon: 'medkit-outline' as const },
          ]
        ).map((option) => {
          const selected = type === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setType(option.id)}
              style={[styles.segment, selected && styles.segmentSelected]}
            >
              <MaterialCommunityIcons
                name={option.icon === 'medkit-outline' ? 'hospital-box-outline' : 'shield-outline'}
                size={16}
                color={selected ? colors.textOnDark : colors.navyMuted}
              />
              <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loadingLocation ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.red} />
          <Text style={styles.loadingText}>Finding your location…</Text>
        </View>
      ) : null}

      {error ? <MessageBanner message={error} /> : null}

      {mapUri ? (
        <View style={styles.mapWrap}>
          <StaticMap uri={mapUri} height={190} />
          <View style={styles.mapLegend}>
            <View style={[styles.legendDot, { backgroundColor: colors.red }]} />
            <Text style={styles.legendText}>You</Text>
            <View style={[styles.legendDot, { backgroundColor: colors.navy }]} />
            <Text style={styles.legendText}>{type === 'police' ? 'Police' : 'Hospitals'}</Text>
          </View>
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {type === 'police' ? 'Police stations' : 'Hospitals'}
        </Text>
        <View style={styles.headerActions}>
          <Pressable onPress={() => void locate()} hitSlop={8}>
            <Text style={styles.headerAction}>Update location</Text>
          </Pressable>
          {coordinate ? (
            <Pressable onPress={() => void loadFacilities()} hitSlop={8}>
              <Text style={styles.headerAction}>Refresh</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.red} />
          <Text style={styles.loadingText}>Searching nearby…</Text>
        </View>
      ) : null}

      {!loading && !error && results.length === 0 && coordinate ? (
        <View style={styles.emptyCard}>
          <MaterialCommunityIcons name="map" size={30} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>No results found</Text>
          <Text style={styles.emptyBody}>
            Try updating your location or widening the search area.
          </Text>
        </View>
      ) : null}

      {results.map((facility) => (
        <View key={facility.id} style={styles.facilityCard}>
          <View style={styles.facilityTop}>
            <View style={styles.facilityIcon}>
              <MaterialCommunityIcons
                name={type === 'police' ? 'shield-outline' : 'hospital-box-outline'}
                size={18}
                color={colors.red}
              />
            </View>
            <View style={styles.facilityText}>
              <Text style={styles.facilityName}>{facility.name}</Text>
              <Text style={styles.facilityAddress}>{facility.address}</Text>
            </View>
            <Text style={styles.distance}>{formatDistance(facility.distanceMeters)}</Text>
          </View>

          <View style={styles.facilityMeta}>
            {facility.openNow !== null ? (
              <View style={styles.metaItem}>
                <MaterialCommunityIcons
                  name={facility.openNow ? 'clock-outline' : 'close-circle-outline'}
                  size={14}
                  color={facility.openNow ? colors.success : colors.textMuted}
                />
                <Text style={styles.metaText}>{facility.openNow ? 'Open now' : 'Closed'}</Text>
              </View>
            ) : null}
            {facility.phone ? (
              <Pressable
                onPress={() => void Linking.openURL(`tel:${facility.phone}`)}
                style={styles.metaItem}
              >
                <MaterialCommunityIcons name="phone" size={14} color={colors.red} />
                <Text style={[styles.metaText, styles.phoneText]}>{facility.phone}</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.facilityActions}>
            <Button
              title="Directions"
              icon="navigate-outline"
              onPress={() => navigate(facility)}
              style={styles.facilityButton}
            />
            {facility.phone ? (
              <Button
                title="Call"
                variant="outline"
                icon="call-outline"
                onPress={() => void Linking.openURL(`tel:${facility.phone}`)}
                style={styles.facilityButton}
              />
            ) : null}
          </View>
        </View>
      ))}

      <Text style={styles.footnote}>
        Results come from Google Places. Availability and phone numbers can change — call ahead
        when possible.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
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
  headerText: { flex: 1, gap: 2 },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  headerSubtitle: { fontSize: 12.5, color: colors.textMuted, fontFamily: fonts.regular },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 3,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  segment: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  segmentSelected: { backgroundColor: colors.navy },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.navyMuted,
  },
  segmentTextSelected: { color: colors.textOnDark },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  loadingText: { fontSize: 13, color: colors.textMuted, fontFamily: fonts.regular },
  mapWrap: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: spacing.lg,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  map: { width: '100%', height: 190, backgroundColor: colors.border },
  mapLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: {
    fontSize: 11,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    marginRight: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  headerActions: { flexDirection: 'row', gap: spacing.md },
  headerAction: {
    fontSize: 11.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.red,
  },
  emptyCard: {
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  emptyBody: {
    fontSize: 12.5,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    textAlign: 'center',
  },
  facilityCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md + 2,
    marginBottom: spacing.md,
    gap: spacing.md,
    ...shadow.card,
  },
  facilityTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  facilityIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  facilityText: { flex: 1, gap: 2 },
  facilityName: {
    fontSize: 14.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  facilityAddress: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  distance: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.red,
  },
  facilityMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 11.5, color: colors.textMuted, fontFamily: fonts.regular },
  phoneText: { color: colors.navy, fontFamily: fonts.medium },
  facilityActions: { flexDirection: 'row', gap: spacing.sm },
  facilityButton: { flex: 1, minHeight: 44 },
  footnote: {
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    textAlign: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
});
