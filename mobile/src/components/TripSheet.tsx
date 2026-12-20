import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '../constants/theme';
import { useTripStore } from '../store/tripStore';
import { Button } from './Button';
import { FormModal } from './FormModal';
import { MessageBanner } from './MessageBanner';

/** Shows exactly who will see the trip before anything is shared. */
export function TripSheet() {
  const { sheetOpen, viewers, busy, error, closeSheet, start } = useTripStore();
  const canSee = viewers?.filter((viewer) => viewer.hasAccount) ?? [];
  const cannotSee = viewers?.filter((viewer) => !viewer.hasAccount) ?? [];

  return (
    <FormModal
      visible={sheetOpen}
      title="Share my trip?"
      subtitle="Contacts see your latest location for up to 12 hours, or until you stop. It keeps going while your phone is locked, but stops if you close SheSafe."
      onClose={() => (busy ? undefined : closeSheet())}
    >
      {error ? <MessageBanner message={error} /> : null}
      {!viewers && !error ? <ActivityIndicator color={colors.red} /> : null}
      {canSee.map((viewer) => (
        <View key={viewer.phone} style={styles.row}>
          <Ionicons name="eye-outline" size={18} color={colors.success} />
          <Text style={styles.name}>{viewer.name} can see your trip</Text>
        </View>
      ))}
      {cannotSee.map((viewer) => (
        <View key={viewer.phone} style={styles.row}>
          <Ionicons name="eye-off-outline" size={18} color={colors.textMuted} />
          <Text style={styles.muted}>{viewer.name} has no SheSafe account with this number</Text>
        </View>
      ))}
      {viewers && canSee.length === 0 ? (
        <MessageBanner
          tone="warning"
          message="None of your contacts can see a trip yet. Add a contact who uses SheSafe with the same phone number."
        />
      ) : null}
      <Button
        title="Start sharing"
        icon="navigate-outline"
        onPress={() => void start()}
        loading={busy}
        disabled={canSee.length === 0}
      />
    </FormModal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1, fontSize: 14, fontFamily: fonts.medium, color: colors.navy },
  muted: { flex: 1, fontSize: 13, fontFamily: fonts.regular, color: colors.textMuted },
});
