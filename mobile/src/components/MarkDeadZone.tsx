import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, shadow, spacing } from '../constants/theme';
import { useZoneStore } from '../store/zoneStore';
import { Button } from './Button';
import { MessageBanner } from './MessageBanner';

/** Home screen: lets someone mark a place without network, so they are warned next time. */
export function MarkDeadZone() {
  const { available, marked, here, marking, markError, markHere, unmark } = useZoneStore();
  // The card about location permission is already shown in this case.
  if (!available) return null;
  const isMarked = here !== null && marked.includes(here);

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Ionicons name="cellular-outline" size={20} color={colors.navy} />
        <View style={styles.text}>
          <Text style={styles.title}>
            {isMarked ? 'This area is marked as no network' : 'No network here?'}
          </Text>
          <Text style={styles.body}>
            {isMarked
              ? 'SheSafe will warn you before you come back.'
              : 'Mark this area, about 550 m wide, to be warned before you come back.'}
          </Text>
        </View>
      </View>
      {markError ? <MessageBanner message={markError} /> : null}
      <Button
        title={isMarked ? 'Remove mark' : 'No network here'}
        variant="outline"
        loading={marking}
        onPress={() => void (isMarked ? unmark(here) : markHere())}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700', fontFamily: fonts.bold, color: colors.navy },
  body: { fontSize: 12.5, lineHeight: 18, fontFamily: fonts.regular, color: colors.textMuted },
});
