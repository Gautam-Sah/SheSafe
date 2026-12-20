import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '../constants/theme';
import { useNetworkStore } from '../store/networkStore';

const TEXT = {
  offline: "You're offline. Contacts can't see new locations.",
  unreachable: "Can't reach SheSafe. Contacts can't see new locations.",
  online: 'Back online',
};

/** Shown above every screen while disconnected, then briefly after reconnecting. */
export function ConnectionBanner() {
  const state = useNetworkStore((store) => store.state);
  const insets = useSafeAreaInsets();
  const wasDisconnected = useRef(false);
  const [justBack, setJustBack] = useState(false);

  useEffect(() => {
    if (state !== 'online') {
      wasDisconnected.current = true;
      setJustBack(false);
      return;
    }
    if (!wasDisconnected.current) return;
    wasDisconnected.current = false;
    setJustBack(true);
    const timer = setTimeout(() => setJustBack(false), 3_000);
    return () => clearTimeout(timer);
  }, [state]);

  if (state === 'online' && !justBack) return null;
  const online = state === 'online';
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        { paddingTop: insets.top + spacing.sm },
        online && { backgroundColor: colors.success },
      ]}
    >
      <Ionicons
        name={online ? 'checkmark-circle' : 'cloud-offline'}
        size={16}
        color={colors.textOnDark}
      />
      <Text style={styles.text}>{TEXT[state]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.navy,
  },
  text: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.textOnDark,
  },
});
