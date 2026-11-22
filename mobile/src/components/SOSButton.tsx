import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, shadow, spacing } from '../constants/theme';

interface SOSButtonProps {
  onActivated: () => void;
  busy?: boolean;
}

const HOLD_DURATION_MS = 3000;

export function SOSButton({ onActivated, busy = false }: SOSButtonProps) {
  const progress = useRef(new Animated.Value(0)).current;
  const [holding, setHolding] = useState(false);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const cancel = () => {
    progress.stopAnimation();
    progress.setValue(0);
    setHolding(false);
  };

  const begin = () => {
    if (busyRef.current) return;
    setHolding(true);
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: HOLD_DURATION_MS,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (!finished) return;
      setHolding(false);
      progress.setValue(0);
      onActivated();
    });
  };

  const ringScale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] });
  const ringOpacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });

  return (
    <View style={styles.wrap}>
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="SOS. Press and hold for three seconds to start an emergency."
        accessibilityHint="Holding for three seconds creates an emergency and starts sharing your location."
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPressIn={begin}
        onPressOut={cancel}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <LinearGradient
          colors={holding ? ['#8F0928', '#4A0719'] : [colors.neonRed, colors.red]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.gradient}
        >
          {busy ? (
            <>
              <ActivityIndicator color={colors.textOnDark} />
              <Text style={styles.busyText}>Starting…</Text>
            </>
          ) : (
            <>
              <Ionicons name="shield" size={34} color={colors.textOnDark} />
              <Text style={styles.label}>{holding ? 'Keep holding' : 'SOS'}</Text>
              <Text style={styles.hint}>{holding ? 'Release to cancel' : 'Hold 3 seconds'}</Text>
            </>
          )}
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    width: 236,
    height: 236,
    marginVertical: spacing.md,
  },
  ring: {
    position: 'absolute',
    width: 214,
    height: 214,
    borderRadius: 107,
    borderWidth: 2,
    borderColor: colors.neonRed,
  },
  button: {
    width: 188,
    height: 188,
    borderRadius: 94,
    ...shadow.glow,
  },
  pressed: { opacity: 0.9 },
  gradient: {
    flex: 1,
    borderRadius: 94,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderWidth: 4,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  label: {
    fontSize: 34,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
    letterSpacing: 2,
    textAlign: 'center',
  },
  hint: {
    fontSize: 11.5,
    fontFamily: fonts.medium,
    fontWeight: '500',
    color: 'rgba(248, 250, 255, 0.85)',
    textAlign: 'center',
  },
  busyText: {
    fontSize: 14,
    fontFamily: fonts.semibold,
    fontWeight: '600',
    color: colors.textOnDark,
  },
});
