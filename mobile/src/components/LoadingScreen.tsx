import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '../constants/theme';

export function LoadingScreen({ label = 'Securing your session…' }: { label?: string }) {
  return (
    <View style={styles.container}>
      <View style={styles.badge}>
        <Ionicons name="shield-checkmark" size={34} color={colors.textOnDark} />
      </View>
      <Text style={styles.brand}>SheSafe</Text>
      <ActivityIndicator color={colors.red} style={styles.spinner} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  brand: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
    letterSpacing: 0.5,
  },
  spinner: { marginTop: spacing.sm },
  label: { color: colors.textMuted, fontSize: 13.5, fontFamily: fonts.regular },
});
