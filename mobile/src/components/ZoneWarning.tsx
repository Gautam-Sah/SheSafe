import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, shadow, spacing } from '../constants/theme';
import { useEmergencyStore } from '../store/emergencyStore';
import { useTripStore } from '../store/tripStore';
import { useZoneStore } from '../store/zoneStore';
import { Button } from './Button';

const VISIBLE_MS = 60_000;

export function ZoneWarning() {
  const warning = useZoneStore((store) => store.warning);
  const dismiss = useZoneStore((store) => store.dismissWarning);
  const sosActive = useEmergencyStore((store) => store.session?.status === 'active');
  const tripActive = useTripStore((store) => store.trip !== null);
  const openSheet = useTripStore((store) => store.openSheet);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!warning) return;
    const timer = setTimeout(dismiss, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [warning, dismiss]);

  if (!warning) return null;
  const sharing = sosActive || tripActive;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={[styles.card, { bottom: insets.bottom + 80 }]}
    >
      <View style={styles.row}>
        <Ionicons name="cellular-outline" size={22} color={colors.textOnDark} />
        <Text style={styles.title}>
          {warning === 'confirmed' ? 'No network ahead' : 'Network may be weak ahead'}
        </Text>
      </View>
      <Text style={styles.body}>
        {sharing
          ? 'Your latest location is being sent to your contacts. New updates may stop soon.'
          : 'Your contacts may not be able to reach you there. Share your location now?'}
      </Text>
      <View style={styles.row}>
        {sharing ? (
          <Button title="OK" onPress={dismiss} style={styles.button} />
        ) : (
          <>
            <Button
              title="Share my location"
              onPress={() => {
                dismiss();
                openSheet();
              }}
              style={styles.button}
            />
            <Button title="Not now" variant="secondary" onPress={dismiss} style={styles.button} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.navySoft,
    ...shadow.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  body: { fontSize: 13.5, lineHeight: 19, fontFamily: fonts.regular, color: colors.textOnDark },
  button: { flex: 1 },
});
