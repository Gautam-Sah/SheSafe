import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { FormModal } from '../../src/components/FormModal';
import { Input } from '../../src/components/Input';
import { MessageBanner } from '../../src/components/MessageBanner';
import { Screen } from '../../src/components/Screen';
import { colors, fonts, radius, shadow, spacing } from '../../src/constants/theme';
import { changePassword } from '../../src/services/auth';
import { useAuthStore } from '../../src/store/authStore';
import { useEmergencyStore } from '../../src/store/emergencyStore';
import { useZoneStore } from '../../src/store/zoneStore';
import { getApiErrorMessage } from '../../src/utils/errors';
import {
  initials,
  normalizePhone,
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
  validatePhone,
} from '../../src/utils/validation';

type Notice = { message: string; tone: 'success' | 'error' } | null;

export default function ProfileScreen() {
  const user = useAuthStore((state) => state.user);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const deleteAccount = useAuthStore((state) => state.deleteAccount);
  const logout = useAuthStore((state) => state.logout);
  const hasUnsentData = useAuthStore((state) => state.hasUnsentData);
  const contributing = useZoneStore((state) => state.contributing);
  const setContributing = useZoneStore((state) => state.setContributing);
  const attribution = useZoneStore((state) => state.attribution);
  const marked = useZoneStore((state) => state.marked);
  const clearMarks = useZoneStore((state) => state.clearMarks);

  const [notice, setNotice] = useState<Notice>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editErrors, setEditErrors] = useState<Record<string, string | undefined>>({});
  const [editFormError, setEditFormError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string | undefined>>({});
  const [passwordFormError, setPasswordFormError] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!user) return null;

  const openEdit = () => {
    setEditName(user.name);
    setEditEmail(user.email);
    setEditPhone(user.phone);
    setEditErrors({});
    setEditFormError(null);
    setEditOpen(true);
  };

  const saveProfile = async () => {
    const errors = {
      name: validateName(editName),
      email: validateEmail(editEmail),
      phone: validatePhone(editPhone),
    };
    setEditErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    setEditFormError(null);
    setEditSaving(true);
    try {
      await updateProfile({
        name: editName.trim(),
        email: editEmail.trim().toLowerCase(),
        phone: normalizePhone(editPhone),
      });
      setEditOpen(false);
      setNotice({ message: 'Profile updated successfully.', tone: 'success' });
    } catch (error) {
      setEditFormError(getApiErrorMessage(error));
    } finally {
      setEditSaving(false);
    }
  };

  const openPassword = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordErrors({});
    setPasswordFormError(null);
    setPasswordOpen(true);
  };

  const savePassword = async () => {
    const errors = {
      currentPassword: currentPassword ? undefined : 'Current password is required',
      newPassword: validatePassword(newPassword),
      confirmPassword: validateConfirmPassword(newPassword, confirmPassword),
    };
    if (currentPassword && newPassword && currentPassword === newPassword) {
      errors.newPassword = 'New password must be different from the current password';
    }
    setPasswordErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    setPasswordFormError(null);
    setPasswordSaving(true);
    try {
      await changePassword({ currentPassword, newPassword, confirmPassword });
      setPasswordOpen(false);
      setNotice({ message: 'Password updated successfully.', tone: 'success' });
    } catch (error) {
      setPasswordFormError(getApiErrorMessage(error));
    } finally {
      setPasswordSaving(false);
    }
  };

  const confirmLogout = async () => {
    if (useEmergencyStore.getState().session?.status === 'active') {
      Alert.alert('Your SOS is still active', 'Resolve your emergency before logging out.');
      return;
    }
    const unsent = await hasUnsentData().catch(() => false);
    const message = unsent
      ? "Some updates haven't reached your contacts yet. If you log out now, saved locations will be lost, and your contacts won't be told that your SOS or trip ended until you sign in again."
      : 'You will need to sign in again to access your account. Any trip you are sharing will end.';
    Alert.alert('Log out?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void logout() },
    ]);
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete your account?',
      'This permanently removes your profile, emergency contacts, and location history. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteAccount();
            } catch (error) {
              setNotice({ message: getApiErrorMessage(error), tone: 'error' });
            }
          },
        },
      ],
    );
  };

  const memberSince = new Date(user.createdAt).toLocaleDateString(undefined, {
    month: 'short',
    year: 'numeric',
  });

  return (
    <Screen>
      <Text style={styles.screenTitle}>Profile</Text>

      {notice ? <MessageBanner message={notice.message} tone={notice.tone} /> : null}

      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials(user.name)}</Text>
        </View>
        <View style={styles.identity}>
          <Text style={styles.name}>{user.name}</Text>
          <Text style={styles.email}>{user.email}</Text>
          <Text style={styles.memberSince}>Member since {memberSince}</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Account details</Text>
      <View style={styles.card}>
        <DetailRow icon="email" label="Email address" value={user.email} />
        <View style={styles.divider} />
        <DetailRow icon="phone" label="Phone number" value={user.phone} />
      </View>

      <Text style={styles.sectionTitle}>Security</Text>
      <View style={styles.card}>
        <ActionRow
          icon="account-edit"
          label="Edit profile"
          onPress={openEdit}
        />
        <View style={styles.divider} />
        <ActionRow
          icon="lock"
          label="Change password"
          onPress={openPassword}
        />
      </View>

      <Text style={styles.sectionTitle}>Dead-zone map</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowLabelStrong}>Help map dead zones</Text>
            <Text style={styles.rowLabel}>
              Shares which 550 m map squares have network, without your name or exact location.
              Warnings still work when this is off.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Help map dead zones"
            value={contributing}
            onValueChange={(value) => void setContributing(value)}
            trackColor={{ true: colors.success, false: colors.border }}
            thumbColor={colors.surface}
          />
        </View>
        {marked.length > 0 ? (
          <>
            <View style={styles.divider} />
            <ActionRow
              icon="map-marker-off"
              label={`Remove my marked places (${marked.length})`}
              onPress={() => void clearMarks()}
            />
          </>
        ) : null}
        {attribution ? <Text style={styles.rowLabel}>{attribution}</Text> : null}
      </View>

      <Text style={styles.sectionTitle}>Session</Text>
      <View style={styles.card}>
        <ActionRow
          icon="exit-to-app"
          label="Log out"
          onPress={() => void confirmLogout()}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={confirmDelete}
        style={({ pressed }) => [styles.deleteButton, pressed && { opacity: 0.7 }]}
      >
        <MaterialCommunityIcons name="delete" size={17} color={colors.red} />
        <Text style={styles.deleteText}>Delete account</Text>
      </Pressable>

      <Text style={styles.version}>SheSafe v1.0.0</Text>

      <FormModal
        visible={editOpen}
        title="Edit profile"
        onClose={() => setEditOpen(false)}
      >
        {editFormError ? <MessageBanner message={editFormError} /> : null}
        <Input
          label="Full name"
          value={editName}
          onChangeText={setEditName}
          error={editErrors.name}
          autoCapitalize="words"
        />
        <Input
          label="Email address"
          value={editEmail}
          onChangeText={setEditEmail}
          error={editErrors.email}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <Input
          label="Phone number"
          value={editPhone}
          onChangeText={setEditPhone}
          error={editErrors.phone}
          keyboardType="phone-pad"
        />
        <Button title="Save changes" onPress={() => void saveProfile()} loading={editSaving} />
      </FormModal>

      <FormModal
        visible={passwordOpen}
        title="Change password"
        onClose={() => setPasswordOpen(false)}
      >
        {passwordFormError ? <MessageBanner message={passwordFormError} /> : null}
        <Input
          label="Current password"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          error={passwordErrors.currentPassword}
          secureTextEntry
          autoComplete="current-password"
        />
        <Input
          label="New password"
          value={newPassword}
          onChangeText={setNewPassword}
          error={passwordErrors.newPassword}
          secureTextEntry
        />
        <Input
          label="Confirm new password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          error={passwordErrors.confirmPassword}
          secureTextEntry
        />
        <Button
          title="Update password"
          onPress={() => void savePassword()}
          loading={passwordSaving}
        />
      </FormModal>
    </Screen>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>
        <MaterialCommunityIcons name={icon} size={18} color={colors.red} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
    </View>
  );
}

function ActionRow({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowIcon}>
        <MaterialCommunityIcons name={icon} size={18} color={colors.red} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowLabelStrong}>{label}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screenTitle: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.xl,
    ...shadow.card,
  },
  avatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  identity: { flex: 1, gap: 2 },
  name: { fontSize: 19, fontWeight: '700', fontFamily: fonts.bold, color: colors.navy },
  email: { fontSize: 13.5, color: colors.textMuted, fontFamily: fonts.regular },
  memberSince: {
    fontSize: 12,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
    marginBottom: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xl,
    ...shadow.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md + 2,
  },
  rowPressed: { opacity: 0.65 },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 12, color: colors.textMuted, fontFamily: fonts.regular },
  rowLabelStrong: {
    fontSize: 14.5,
    color: colors.navy,
    fontWeight: '600',
    fontFamily: fonts.semibold,
  },
  rowValue: {
    fontSize: 14.5,
    color: colors.navy,
    fontWeight: '600',
    fontFamily: fonts.semibold,
  },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: 48 },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    marginBottom: spacing.xl,
  },
  deleteText: {
    color: colors.red,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: fonts.semibold,
  },
  version: {
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 12,
    fontFamily: fonts.regular,
    marginTop: 'auto',
    paddingTop: spacing.lg,
  },
});
