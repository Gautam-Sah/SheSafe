import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAudioPlayer } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import { MessageBanner } from '../../src/components/MessageBanner';
import { Screen } from '../../src/components/Screen';
import { RINGTONES, type Ringtone, type RingtoneId } from '../../src/constants/ringtones';
import { colors, fonts, radius, shadow, spacing } from '../../src/constants/theme';
import { DELAY_OPTIONS, useFakeCallStore } from '../../src/store/fakeCallStore';
import { initials } from '../../src/utils/validation';

function delayLabel(seconds: number): string {
  return DELAY_OPTIONS.find((option) => option.seconds === seconds)?.label ?? `${seconds}s`;
}

export default function FakeCallScreen() {
  const config = useFakeCallStore((state) => state.config);
  const status = useFakeCallStore((state) => state.status);
  const scheduledAt = useFakeCallStore((state) => state.scheduledAt);
  const lastOutcome = useFakeCallStore((state) => state.lastOutcome);
  const setConfig = useFakeCallStore((state) => state.setConfig);
  const schedule = useFakeCallStore((state) => state.schedule);
  const cancelSchedule = useFakeCallStore((state) => state.cancelSchedule);
  const dismissOutcome = useFakeCallStore((state) => state.dismissOutcome);

  const [remaining, setRemaining] = useState(0);
  const [nameError, setNameError] = useState<string | undefined>();
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<RingtoneId | null>(null);

  const previewPlayer = useAudioPlayer(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPreview = useCallback(() => {
    if (previewTimer.current) {
      clearTimeout(previewTimer.current);
      previewTimer.current = null;
    }
    previewPlayer.pause();
    setPreviewing(null);
  }, [previewPlayer]);

  useEffect(() => stopPreview, [stopPreview]);

  useEffect(() => {
    if (!lastOutcome) return;
    const timer = setTimeout(dismissOutcome, 5000);
    return () => clearTimeout(timer);
  }, [lastOutcome, dismissOutcome]);

  useEffect(() => {
    if (status !== 'scheduled' || !scheduledAt) {
      setRemaining(0);
      return;
    }
    const tick = () => setRemaining(Math.max(0, Math.ceil((scheduledAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [status, scheduledAt]);

  const validateName = (): boolean => {
    const value = config.callerName.trim();
    if (!value) {
      setNameError('Caller name is required');
      return false;
    }
    if (value.length > 40) {
      setNameError('Caller name is too long');
      return false;
    }
    setNameError(undefined);
    return true;
  };

  const handleSchedule = () => {
    if (!validateName()) return;
    stopPreview();
    schedule();
  };

  const previewRingtone = (ringtone: Ringtone) => {
    if (previewing === ringtone.id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      previewPlayer.replace(ringtone.source);
      previewPlayer.loop = true;
      previewPlayer.play();
      setPreviewing(ringtone.id);
      previewTimer.current = setTimeout(() => {
        previewPlayer.pause();
        setPreviewing(null);
      }, 6000);
    } catch {
      setPhotoError('Could not preview this ringtone on this device.');
    }
  };

  const pickPhoto = async () => {
    setPhotoError(null);
    try {
      // The system photo picker does not require a media-library permission prompt.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setConfig({ photoUri: result.assets[0].uri });
      }
    } catch {
      setPhotoError('Could not open your photo library. Please try again.');
    }
  };

  const callerName = config.callerName.trim() || 'Mom';
  const scheduled = status === 'scheduled';

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.screenTitle}>Fake call</Text>
      </View>

      {lastOutcome && !scheduled ? (
        <MessageBanner
          tone="success"
          message={lastOutcome === 'declined' ? 'Simulated call declined.' : 'Simulated call ended.'}
        />
      ) : null}
      {scheduled ? (
        <View style={styles.scheduledCard}>
          <View style={styles.scheduledIcon}>
            <MaterialCommunityIcons name="phone" size={22} color={colors.textOnDark} />
          </View>
          <View style={styles.scheduledText}>
            <Text style={styles.scheduledTitle}>Call scheduled</Text>
            <Text style={styles.scheduledBody}>
              {callerName} will appear in {remaining}s. Keep SheSafe open.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel scheduled fake call"
            onPress={cancelSchedule}
            style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
          >
            <MaterialCommunityIcons name="close" size={18} color={colors.red} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.previewCard}>
        <View style={styles.previewAvatarWrap}>
          {config.photoUri ? (
            <Image source={{ uri: config.photoUri }} style={styles.previewAvatar} />
          ) : (
            <View style={[styles.previewAvatar, styles.previewAvatarFallback]}>
              <Text style={styles.previewInitials}>{initials(callerName)}</Text>
            </View>
          )}
          <View style={styles.previewBadge}>
            <MaterialCommunityIcons name="phone" size={14} color={colors.textOnDark} />
          </View>
        </View>
        <Text style={styles.previewName} numberOfLines={1}>
          {callerName}
        </Text>
        <Text style={styles.previewMeta}>Incoming call preview</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Caller</Text>
        <Input
          label="Caller name"
          placeholder="Mom"
          value={config.callerName}
          onChangeText={(value) => {
            setConfig({ callerName: value });
            if (nameError) setNameError(undefined);
          }}
          error={nameError}
          maxLength={40}
          autoCapitalize="words"
          autoCorrect={false}
        />

        <View style={styles.photoRow}>
          <View style={styles.photoInfo}>
            <MaterialCommunityIcons name="image" size={18} color={colors.navyMuted} />
            <View style={styles.photoText}>
              <Text style={styles.photoTitle}>Caller photo</Text>
              <Text style={styles.photoBody}>
                {config.photoUri ? 'Photo selected from your library.' : 'Optional. Initials are used if no photo is set.'}
              </Text>
            </View>
          </View>
          <View style={styles.photoActions}>
            <Pressable onPress={() => void pickPhoto()} hitSlop={6}>
              <Text style={styles.photoAction}>
                {config.photoUri ? 'Change' : 'Choose'}
              </Text>
            </Pressable>
            {config.photoUri ? (
              <Pressable onPress={() => setConfig({ photoUri: null })} hitSlop={6}>
                <Text style={[styles.photoAction, styles.removeAction]}>Remove</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        {photoError ? <MessageBanner message={photoError} tone="warning" /> : null}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Call after</Text>
        <View style={styles.delayRow}>
          {DELAY_OPTIONS.map((option) => {
            const selected = config.delaySeconds === option.seconds;
            return (
              <Pressable
                key={option.seconds}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: scheduled }}
                accessibilityLabel={`Call after ${option.label}`}
                disabled={scheduled}
                onPress={() => setConfig({ delaySeconds: option.seconds })}
                style={[
                  styles.delayChip,
                  selected && styles.delayChipSelected,
                  scheduled && styles.delayChipDisabled,
                ]}
              >
                <Text style={[styles.delayChipText, selected && styles.delayChipTextSelected]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Ringtone</Text>
        {RINGTONES.map((ringtone) => {
          const selected = config.ringtoneId === ringtone.id;
          return (
            <Pressable
              key={ringtone.id}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: scheduled }}
              accessibilityLabel={`${ringtone.name} ringtone`}
              disabled={scheduled}
              onPress={() => {
                stopPreview();
                setConfig({ ringtoneId: ringtone.id });
              }}
              style={[
                styles.ringtoneRow,
                selected && styles.ringtoneRowSelected,
                scheduled && styles.ringtoneRowDisabled,
              ]}
            >
              <View style={[styles.radio, selected && styles.radioSelected]}>
                {selected ? <View style={styles.radioDot} /> : null}
              </View>
              <View style={styles.ringtoneText}>
                <Text style={styles.ringtoneName}>{ringtone.name}</Text>
                <Text style={styles.ringtoneDescription}>{ringtone.description}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  previewing === ringtone.id
                    ? `Stop ${ringtone.name} preview`
                    : `Preview ${ringtone.name}`
                }
                disabled={scheduled}
                onPress={(event) => {
                  event.stopPropagation();
                  previewRingtone(ringtone);
                }}
                hitSlop={8}
                style={({ pressed }) => [styles.previewButton, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons
                  name={previewing === ringtone.id ? 'stop' : 'play'}
                  size={16}
                  color={colors.red}
                />
              </Pressable>
            </Pressable>
          );
        })}
      </View>

      {scheduled ? (
        <Button
          title={`Cancel call (${remaining}s)`}
          onPress={cancelSchedule}
          variant="outline"
          icon="close-circle-outline"
        />
      ) : (
        <Button
          title={`Schedule call in ${delayLabel(config.delaySeconds)}`}
          onPress={handleSchedule}
          icon="call-outline"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, marginTop: spacing.sm, marginBottom: spacing.lg },
  screenTitle: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  scheduledCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.navy,
    borderRadius: radius.lg,
    padding: spacing.md + 2,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  scheduledIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 23, 68, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scheduledText: { flex: 1, gap: 2 },
  scheduledTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  scheduledBody: {
    fontSize: 12.5,
    lineHeight: 18,
    color: 'rgba(248, 250, 255, 0.74)',
    fontFamily: fonts.regular,
  },
  cancelButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  previewAvatarWrap: { marginBottom: spacing.md },
  previewAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.navy,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  previewAvatarFallback: { alignItems: 'center', justifyContent: 'center' },
  previewInitials: {
    fontSize: 32,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  previewBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewName: {
    fontSize: 21,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  previewMeta: {
    fontSize: 12.5,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    marginTop: 2,
  },
  section: { gap: spacing.sm, marginBottom: spacing.lg },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  photoInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  photoText: { flex: 1, gap: 2 },
  photoTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.navy,
  },
  photoBody: {
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  photoActions: { gap: spacing.xs, alignItems: 'flex-end' },
  photoAction: {
    fontSize: 12.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.red,
  },
  removeAction: { color: colors.textMuted },
  delayRow: { flexDirection: 'row', gap: spacing.sm },
  delayChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delayChipSelected: { borderColor: colors.red, backgroundColor: colors.redSoft },
  delayChipDisabled: { opacity: 0.55 },
  delayChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.navyMuted,
  },
  delayChipTextSelected: { color: colors.red },
  ringtoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: spacing.md,
  },
  ringtoneRowSelected: { borderColor: colors.red },
  ringtoneRowDisabled: { opacity: 0.6 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.red },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.red,
  },
  ringtoneText: { flex: 1, gap: 1 },
  ringtoneName: {
    fontSize: 13.5,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.navy,
  },
  ringtoneDescription: {
    fontSize: 11.5,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  previewButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
