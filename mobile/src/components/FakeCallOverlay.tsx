import { Ionicons } from '@expo/vector-icons';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  ImageBackground,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { getRingtone } from '../constants/ringtones';
import { colors, fonts, spacing } from '../constants/theme';
import { useFakeCallStore } from '../store/fakeCallStore';
import { initials } from '../utils/validation';

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function FakeCallOverlay() {
  const status = useFakeCallStore((state) => state.status);
  const config = useFakeCallStore((state) => state.config);
  const callStartedAt = useFakeCallStore((state) => state.callStartedAt);
  const acceptCall = useFakeCallStore((state) => state.acceptCall);
  const declineCall = useFakeCallStore((state) => state.declineCall);
  const endCall = useFakeCallStore((state) => state.endCall);

  const [elapsed, setElapsed] = useState(0);
  const pulse = useRef(new Animated.Value(0)).current;

  const visible = status === 'incoming' || status === 'active';
  const callerName = config.callerName.trim() || 'Unknown caller';

  useEffect(() => {
    if (status !== 'incoming') return;
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);

    let player: ReturnType<typeof createAudioPlayer> | null = null;
    try {
      player = createAudioPlayer(getRingtone(config.ringtoneId).source);
      player.loop = true;
      player.play();
    } catch {
      player = null;
    }

    if (Platform.OS !== 'web') {
      Vibration.vibrate([0, 700, 600], true);
    }

    return () => {
      player?.pause();
      player?.remove();
      if (Platform.OS !== 'web') Vibration.cancel();
    };
  }, [status, config.ringtoneId]);

  useEffect(() => {
    if (status !== 'incoming') {
      pulse.setValue(0);
      return;
    }
    const animation = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1600,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [status, pulse]);

  useEffect(() => {
    if (status !== 'active') {
      setElapsed(0);
      return;
    }
    const startedAt = callStartedAt ?? Date.now();
    setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    const timer = setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [status, callStartedAt]);

  const close = () => {
    if (status === 'active') {
      endCall();
    } else {
      declineCall();
    }
  };

  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] });
  const pulseOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  const content = (
    <View style={styles.root}>
      {config.photoUri ? (
        <ImageBackground
          source={{ uri: config.photoUri }}
          style={StyleSheet.absoluteFill}
          blurRadius={28}
        >
          <View style={styles.photoWash} />
        </ImageBackground>
      ) : (
        <LinearGradient
          colors={['#14284A', '#263B61', '#080F24']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <LinearGradient
        colors={['rgba(6, 10, 22, 0.55)', 'rgba(6, 10, 22, 0.25)', 'rgba(6, 10, 22, 0.92)']}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.top}>
        <Text style={styles.callState}>{status === 'incoming' ? 'Incoming call' : 'Call in progress'}</Text>
        <Text style={styles.callerName} numberOfLines={1}>
          {callerName}
        </Text>
        <Text style={styles.callerMeta}>
          {status === 'active' ? formatDuration(elapsed) : 'mobile'}
        </Text>
      </View>

      <View style={styles.avatarArea}>
        {status === 'incoming' ? (
          <>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.pulseRing,
                { opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
              ]}
            />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.pulseRing,
                styles.pulseRingInner,
                {
                  opacity: pulseOpacity,
                  transform: [
                    { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.2] }) },
                  ],
                },
              ]}
            />
          </>
        ) : null}
        {config.photoUri ? (
          <Image source={{ uri: config.photoUri }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarText}>{initials(callerName)}</Text>
          </View>
        )}
      </View>

      {status === 'incoming' ? (
        <View style={styles.actions}>
          <View style={styles.action}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Decline simulated call"
              onPress={declineCall}
              style={({ pressed }) => [
                styles.callButton,
                styles.declineButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Ionicons
                name="call"
                size={30}
                color={colors.textOnDark}
                style={styles.declineIcon}
              />
            </Pressable>
            <Text style={styles.actionLabel}>Decline</Text>
          </View>

          <View style={styles.action}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Accept simulated call"
              onPress={acceptCall}
              style={({ pressed }) => [
                styles.callButton,
                styles.acceptButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Ionicons name="call" size={30} color={colors.textOnDark} />
            </Pressable>
            <Text style={styles.actionLabel}>Accept</Text>
          </View>
        </View>
      ) : (
        <View style={styles.activeActions}>
          <View style={styles.connectedRow}>
            <View style={styles.connectedDot} />
            <Text style={styles.connectedText}>Simulated call connected</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="End simulated call"
            onPress={endCall}
            style={({ pressed }) => [
              styles.callButton,
              styles.declineButton,
              styles.endButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Ionicons
              name="call"
              size={30}
              color={colors.textOnDark}
              style={styles.declineIcon}
            />
          </Pressable>
          <Text style={styles.actionLabel}>End call</Text>
        </View>
      )}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <StatusBar style="light" />
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#080F24' },
  photoWash: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(7, 11, 22, 0.35)',
  },
  top: {
    paddingTop: 96,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs,
  },
  callState: {
    fontSize: 13,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: 'rgba(248, 250, 255, 0.7)',
    fontFamily: fonts.semibold,
    fontWeight: '600',
  },
  callerName: {
    fontSize: 36,
    color: colors.textOnDark,
    fontFamily: fonts.bold,
    fontWeight: '700',
    textAlign: 'center',
  },
  callerMeta: {
    fontSize: 15,
    color: 'rgba(248, 250, 255, 0.7)',
    fontFamily: fonts.regular,
    letterSpacing: 0.4,
  },
  avatarArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 172,
    height: 172,
    borderRadius: 86,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.55)',
  },
  pulseRingInner: {
    width: 148,
    height: 148,
    borderRadius: 74,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  avatar: {
    width: 142,
    height: 142,
    borderRadius: 71,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    backgroundColor: '#263B61',
  },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarText: {
    fontSize: 46,
    color: colors.textOnDark,
    fontFamily: fonts.bold,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.xl,
    paddingBottom: 72,
  },
  action: { alignItems: 'center', gap: spacing.sm },
  activeActions: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingBottom: 64,
  },
  connectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  connectedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#37D67A',
  },
  connectedText: {
    fontSize: 12.5,
    color: 'rgba(248, 250, 255, 0.65)',
    fontFamily: fonts.regular,
  },
  callButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptButton: { backgroundColor: '#16A34A' },
  declineButton: { backgroundColor: '#DC2626' },
  endButton: { marginTop: spacing.sm },
  declineIcon: { transform: [{ rotate: '135deg' }] },
  buttonPressed: { opacity: 0.75, transform: [{ scale: 0.96 }] },
  actionLabel: {
    fontSize: 14,
    color: colors.textOnDark,
    fontFamily: fonts.medium,
    fontWeight: '500',
  },
});
