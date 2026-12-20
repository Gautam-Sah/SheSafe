import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { MessageBanner } from '../../src/components/MessageBanner';
import { Screen } from '../../src/components/Screen';
import { MarkDeadZone } from '../../src/components/MarkDeadZone';
import { PushNotice } from '../../src/components/PushNotice';
import { PresenceNotice } from '../../src/components/PresenceNotice';
import { SOSButton } from '../../src/components/SOSButton';
import { SharedTrips, TripSection } from '../../src/components/TripSection';
import { colors, fonts, radius, shadow, spacing } from '../../src/constants/theme';
import { useAuthStore } from '../../src/store/authStore';
import { useEmergencyStore } from '../../src/store/emergencyStore';
import { useFakeCallStore } from '../../src/store/fakeCallStore';
import { errorKind, getApiErrorMessage } from '../../src/utils/errors';
import { initials } from '../../src/utils/validation';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const user = useAuthStore((state) => state.user);
  const emergencySession = useEmergencyStore((state) => state.session);
  const startingSOS = useEmergencyStore((state) => state.starting);
  const startSOS = useEmergencyStore((state) => state.startSOS);
  const alerts = useEmergencyStore((state) => state.alerts);
  const dismissAlert = useEmergencyStore((state) => state.dismissAlert);
  const [sosError, setSosError] = useState<string | null>(null);
  const startIncoming = useFakeCallStore((state) => state.startIncoming);
  const [quickCallCountdown, setQuickCallCountdown] = useState<number | null>(null);

  useEffect(() => {
    if (quickCallCountdown === null) return;
    if (quickCallCountdown === 0) {
      setQuickCallCountdown(null);
      startIncoming();
      return;
    }
    const timer = setTimeout(() => setQuickCallCountdown((value) => (value ?? 1) - 1), 1000);
    return () => clearTimeout(timer);
  }, [quickCallCountdown, startIncoming]);

  const handleSOS = async () => {
    setSosError(null);
    try {
      await startSOS();
      router.push('/emergency/active');
    } catch (error) {
      setSosError(
        errorKind(error) === 'network'
          ? 'We could not confirm your SOS. Assume nobody has been alerted: try again, or call for help.'
          : getApiErrorMessage(error),
      );
    }
  };

  if (!user) return null;
  const firstName = user.name.trim().split(/\s+/)[0] ?? user.name;

  return (
    <Screen>
      <Modal
        visible={quickCallCountdown !== null}
        animationType="fade"
        presentationStyle="fullScreen"
      >
        <StatusBar style="light" />
        <View style={styles.countdownRoot}>
          <Text style={styles.countdownTitle}>Incoming call</Text>
          <View style={styles.countdownCircle}>
            <Text style={styles.countdownNumber}>{quickCallCountdown}</Text>
          </View>
          <Text style={styles.countdownHint}>Preparing your call</Text>
        </View>
      </Modal>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.kicker}>{greeting()}</Text>
          <Text style={styles.name}>{firstName}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          onPress={() => router.push('/(tabs)/profile')}
          style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
        >
          <Text style={styles.avatarText}>{initials(user.name)}</Text>
        </Pressable>
      </View>

      {alerts.map((alert) => (
        <View key={alert.emergencyId} style={styles.alertCard}>
          <View style={styles.alertIcon}>
            <Ionicons name="alert-circle" size={22} color={colors.textOnDark} />
          </View>
          <View style={styles.alertText}>
            <Text style={styles.alertTitle}>{alert.ownerName} needs help</Text>
            <Text style={styles.alertBody}>
              {alert.status === 'active'
                ? 'A trusted contact started an emergency.'
                : 'This emergency has been resolved.'}
            </Text>
            {alert.status === 'active' ? (
              <PresenceNotice lastSeenAt={alert.lastSeenAt} lastLocationAt={alert.lastLocationAt} />
            ) : null}
            <View style={styles.alertActions}>
              <Pressable
                onPress={() => router.push(`/emergency/${alert.emergencyId}`)}
                hitSlop={6}
              >
                <Text style={styles.alertLink}>View location</Text>
              </Pressable>
              <Pressable onPress={() => dismissAlert(alert.emergencyId)} hitSlop={6}>
                <Text style={styles.alertDismiss}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ))}

      <SharedTrips />

      {sosError ? <MessageBanner message={sosError} /> : null}

      {emergencySession?.status === 'active' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open active emergency"
          onPress={() => router.push('/emergency/active')}
          style={styles.activeEmergencyCard}
        >
          <View style={styles.alertIcon}>
            <Ionicons name="radio" size={22} color={colors.textOnDark} />
          </View>
          <View style={styles.alertText}>
            <Text style={styles.alertTitle}>Emergency active</Text>
            <Text style={styles.alertBody}>Tap to see location sharing or to resolve it.</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textOnDark} />
        </Pressable>
      ) : (
        <View style={styles.sosSection}>
          <SOSButton onActivated={() => void handleSOS()} busy={startingSOS} />
        </View>
      )}

      <PushNotice />
      <TripSection />
      <MarkDeadZone />

      <View style={styles.quickActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Manage emergency contacts"
          onPress={() => router.push('/(tabs)/contacts')}
          style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
        >
          <Ionicons name="people" size={26} color={colors.textOnDark} />
          <Text style={styles.circleButtonLabel}>Contact list</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find nearby police and hospitals"
          onPress={() => router.push('/nearby')}
          style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
        >
          <Ionicons name="map" size={26} color={colors.textOnDark} />
          <Text style={styles.circleButtonLabel}>Nearby help</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open fake call"
          onPress={() => {
            setQuickCallCountdown(5);
          }}
          style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
        >
          <Ionicons name="call" size={26} color={colors.textOnDark} />
          <Text style={styles.circleButtonLabel}>Fake call</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
    marginTop: spacing.sm,
  },
  headerText: { gap: 2 },
  kicker: { fontSize: 14, color: colors.textMuted, fontFamily: fonts.regular },
  name: {
    fontSize: 28,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.surface,
    ...shadow.card,
  },
  avatarText: {
    color: colors.textOnDark,
    fontSize: 17,
    fontWeight: '700',
    fontFamily: fonts.bold,
  },
  pressed: { opacity: 0.85 },
  sosSection: { alignItems: 'center', marginBottom: spacing.xl },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.red,
    borderRadius: radius.lg,
    padding: spacing.md + 2,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  activeEmergencyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.red,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  alertIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertText: { flex: 1, gap: 3 },
  alertTitle: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  alertBody: {
    fontSize: 12,
    lineHeight: 17,
    color: 'rgba(248, 250, 255, 0.86)',
    fontFamily: fonts.regular,
  },
  alertActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.xs },
  alertLink: {
    fontSize: 12.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
    textDecorationLine: 'underline',
  },
  alertDismiss: {
    fontSize: 12.5,
    fontFamily: fonts.regular,
    color: 'rgba(248, 250, 255, 0.72)',
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
  },
  circleButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  circleButtonLabel: {
    fontSize: 10,
    fontFamily: fonts.medium,
    color: 'rgba(248, 250, 255, 0.7)',
    marginTop: 4,
  },
  countdownRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navy,
    gap: spacing.xl,
  },
  countdownTitle: {
    color: colors.textOnDark,
    fontSize: 20,
    fontFamily: fonts.semibold,
  },
  countdownCircle: {
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 8,
    borderColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navySoft,
  },
  countdownNumber: {
    color: colors.textOnDark,
    fontSize: 96,
    fontFamily: fonts.bold,
  },
  countdownHint: {
    color: 'rgba(248, 250, 255, 0.72)',
    fontSize: 14,
    fontFamily: fonts.regular,
  },
});
