import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, spacing } from '../constants/theme';

type BannerTone = 'error' | 'success' | 'info' | 'warning';

const TONES: Record<
  BannerTone,
  { background: string; border: string; text: string; icon: 'alert-circle' | 'checkmark-circle' | 'information-circle' | 'warning' }
> = {
  error: {
    background: colors.redSoft,
    border: '#FFC2CD',
    text: '#9B001D',
    icon: 'alert-circle',
  },
  success: {
    background: colors.successSoft,
    border: '#B9EBD5',
    text: '#076B43',
    icon: 'checkmark-circle',
  },
  info: {
    background: '#EAF0FF',
    border: '#CBD9FF',
    text: colors.navySoft,
    icon: 'information-circle',
  },
  warning: {
    background: colors.warningSoft,
    border: '#F7DDA8',
    text: '#8A5A00',
    icon: 'warning',
  },
};

interface MessageBannerProps {
  message: string;
  tone?: BannerTone;
}

export function MessageBanner({ message, tone = 'error' }: MessageBannerProps) {
  const palette = TONES[tone];
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.container,
        { backgroundColor: palette.background, borderColor: palette.border },
      ]}
    >
      <Ionicons name={palette.icon} size={18} color={palette.text} />
      <Text style={[styles.text, { color: palette.text }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  text: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: fonts.medium,
    fontWeight: '500',
  },
});
