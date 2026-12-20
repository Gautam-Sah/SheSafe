import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, shadow, spacing } from '../constants/theme';
import { usePushStore } from '../store/pushStore';
import { Button } from './Button';

/** Home screen: says so when an SOS from a contact could not reach this phone. */
export function PushNotice() {
  const { status, busy, register } = usePushStore();
  const [asked, setAsked] = useState(false);
  if (status !== 'blocked' && status !== 'failed') return null;
  const openSettings = status === 'blocked' && asked;

  const fix = async () => {
    if (openSettings) {
      await Linking.openSettings();
      return;
    }
    await register(true);
    setAsked(true);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>SOS alerts are off</Text>
      <Text style={styles.body}>
        {status === 'blocked'
          ? "Allow notifications, or you won't know that someone needs help while SheSafe is closed."
          : "Alerts could not be set up. Until they are, you won't know that someone needs help while SheSafe is closed."}
      </Text>
      <Button
        title={openSettings ? 'Open settings' : status === 'blocked' ? 'Allow notifications' : 'Try again'}
        variant="outline"
        loading={busy}
        onPress={() => void fix()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  title: { fontSize: 15, fontWeight: '700', fontFamily: fonts.bold, color: colors.navy },
  body: { fontSize: 12.5, lineHeight: 18, fontFamily: fonts.regular, color: colors.textMuted },
});
