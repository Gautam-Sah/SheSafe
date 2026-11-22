import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../src/components/Button';
import { FormModal } from '../../src/components/FormModal';
import { Input } from '../../src/components/Input';
import { MessageBanner } from '../../src/components/MessageBanner';
import { Screen } from '../../src/components/Screen';
import { colors, fonts, radius, shadow, spacing } from '../../src/constants/theme';
import { checkPhoneStatus } from '../../src/services/contacts';
import {
  MAX_CONTACTS,
  nextAvailablePriority,
  useContactsStore,
} from '../../src/store/contactsStore';
import type { EmergencyContact } from '../../src/types';
import { getApiErrorMessage } from '../../src/utils/errors';
import {
  initials,
  normalizePhone,
  validateName,
  validatePhone,
} from '../../src/utils/validation';

type Notice = { message: string; tone: 'success' | 'error' } | null;
type FieldErrors = { name?: string; phone?: string };

const PRIORITIES = [1, 2, 3, 4, 5];

export default function ContactsScreen() {
  const contacts = useContactsStore((state) => state.contacts);
  const status = useContactsStore((state) => state.status);
  const loadError = useContactsStore((state) => state.error);
  const load = useContactsStore((state) => state.load);
  const addContact = useContactsStore((state) => state.addContact);
  const updateContact = useContactsStore((state) => state.updateContact);
  const removeContact = useContactsStore((state) => state.removeContact);

  const [notice, setNotice] = useState<Notice>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EmergencyContact | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneStatus, setPhoneStatus] = useState<'idle' | 'checking' | 'found' | 'not-found'>('idle');
  const [priority, setPriority] = useState(1);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<EmergencyContact | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!formOpen) {
      setPhoneStatus('idle');
      return;
    }
    const normalized = normalizePhone(phone);
    if (validatePhone(phone)) {
      setPhoneStatus('idle');
      return;
    }
    setPhoneStatus('checking');
    const timer = setTimeout(() => {
      void checkPhoneStatus(normalized)
        .then((exists) => setPhoneStatus(exists ? 'found' : 'not-found'))
        .catch(() => setPhoneStatus('idle'));
    }, 450);
    return () => clearTimeout(timer);
  }, [formOpen, phone]);

  const isFull = contacts.length >= MAX_CONTACTS;

  const openAdd = () => {
    setName('');
    setPhone('');
    setPhoneStatus('idle');
    setPriority(nextAvailablePriority(contacts));
    setEditing(null);
    setErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (contact: EmergencyContact) => {
    setName(contact.name);
    setPhone(contact.phone);
    setPhoneStatus('idle');
    setPriority(contact.priority);
    setEditing(contact);
    setErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
  };

  const save = async () => {
    const nextErrors: FieldErrors = {
      name: validateName(name),
      phone: validatePhone(phone),
    };
    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.phone) return;

    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        phone: normalizePhone(phone),
        priority,
      };
      if (editing) {
        await updateContact(editing._id, payload);
        setNotice({ message: `${payload.name} was updated.`, tone: 'success' });
      } else {
        await addContact(payload);
        setNotice({ message: `${payload.name} was added as a trusted contact.`, tone: 'success' });
      }
      setFormOpen(false);
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const openDelete = (contact: EmergencyContact) => {
    setDeleteError(null);
    setDeleting(contact);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteSaving(true);
    setDeleteError(null);
    try {
      await removeContact(deleting._id);
      setNotice({ message: `${deleting.name} was removed.`, tone: 'success' });
      setDeleting(null);
    } catch (error) {
      setDeleteError(getApiErrorMessage(error));
    } finally {
      setDeleteSaving(false);
    }
  };

  const usedPriorities = new Set(
    contacts
      .filter((contact) => contact._id !== editing?._id)
      .map((contact) => contact.priority),
  );

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.screenTitle}>Emergency contacts</Text>
        </View>
        <View style={[styles.counter, isFull && styles.counterFull]}>
          <Text style={[styles.counterText, isFull && styles.counterTextFull]}>
            {contacts.length}/{MAX_CONTACTS}
          </Text>
        </View>
      </View>

      {notice ? <MessageBanner message={notice.message} tone={notice.tone} /> : null}

      {status === 'loading' && contacts.length === 0 ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.red} />
          <Text style={styles.loadingText}>Loading your trusted contacts…</Text>
        </View>
      ) : null}

      {status === 'error' && contacts.length === 0 ? (
        <View style={styles.stateCard}>
          <MaterialCommunityIcons name="cloud-off-outline" size={34} color={colors.red} />
          <Text style={styles.stateTitle}>Could not load contacts</Text>
          <Text style={styles.stateBody}>{loadError}</Text>
          <Button title="Try again" onPress={() => void load()} variant="outline" />
        </View>
      ) : null}

      {status !== 'loading' && contacts.length === 0 && status !== 'error' ? (
        <View style={styles.stateCard}>
          <View style={styles.stateIcon}>
            <MaterialCommunityIcons name="account-group" size={32} color={colors.red} />
          </View>
          <Text style={styles.stateTitle}>No trusted contacts yet</Text>
          <Text style={styles.stateBody}>
            Add up to five people you trust. They will be the only contacts authorized to see
            your emergency information and location.
          </Text>
        </View>
      ) : null}

      {contacts.map((contact) => (
        <View key={contact._id} style={styles.contactCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(contact.name)}</Text>
          </View>
          <View style={styles.contactText}>
            <View style={styles.nameRow}>
              <Text style={styles.contactName} numberOfLines={1}>
                {contact.name}
              </Text>
              <View style={styles.priorityTag}>
                <Text style={styles.priorityTagText}>Priority {contact.priority}</Text>
              </View>
            </View>
            <Text style={styles.contactPhone}>{contact.phone}</Text>
          </View>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${contact.name}`}
              hitSlop={6}
              onPress={() => openEdit(contact)}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="account-edit" size={19} color={colors.navy} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Delete ${contact.name}`}
              hitSlop={6}
              onPress={() => openDelete(contact)}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="delete" size={19} color={colors.red} />
            </Pressable>
          </View>
        </View>
      ))}

      {isFull ? (
        <MessageBanner
          tone="warning"
          message="You have saved all five contacts. Delete one to add someone new."
        />
      ) : null}

      <Button
        title={contacts.length === 0 ? 'Add your first contact' : 'Add contact'}
        icon="person-add-outline"
        onPress={openAdd}
        disabled={isFull}
        style={styles.addButton}
      />

      <FormModal
        visible={formOpen}
        title={editing ? 'Edit contact' : 'Add contact'}
        onClose={closeForm}
      >
        {formError ? <MessageBanner message={formError} /> : null}
        <Input
          label="Full name"
          placeholder="e.g. Mum"
          value={name}
          onChangeText={setName}
          error={errors.name}
          autoCapitalize="words"
          autoComplete="name"
          maxLength={80}
        />
        <Input
          label="Phone number"
          placeholder="+91 98765 43210"
          value={phone}
          onChangeText={setPhone}
          error={errors.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        {phoneStatus !== 'idle' ? (
          <View style={styles.phoneStatus}>
            <MaterialCommunityIcons
              name={phoneStatus === 'found' ? 'check-circle' : phoneStatus === 'not-found' ? 'alert-circle' : 'loading'}
              size={16}
              color={phoneStatus === 'found' ? colors.success : phoneStatus === 'not-found' ? colors.warning : colors.textMuted}
            />
            <Text style={[styles.phoneStatusText, phoneStatus === 'found' && styles.phoneFound, phoneStatus === 'not-found' && styles.phoneNotFound]}>
              {phoneStatus === 'checking'
                ? 'Checking SheSafe accounts…'
                : phoneStatus === 'found'
                  ? 'This number belongs to a SheSafe account.'
                  : 'No SheSafe account found for this number.'}
            </Text>
          </View>
        ) : null}

        <View style={styles.priorityBlock}>
          <Text style={styles.priorityLabel}>Priority</Text>
          <View style={styles.priorityRow}>
            {PRIORITIES.map((value) => {
              const selected = priority === value;
              const unavailable = usedPriorities.has(value);
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: unavailable }}
                  accessibilityLabel={`Priority ${value}`}
                  disabled={unavailable}
                  onPress={() => setPriority(value)}
                  style={[
                    styles.priorityChip,
                    selected && styles.priorityChipSelected,
                    unavailable && styles.priorityChipDisabled,
                  ]}
                >
                  <Text
                    style={[
                      styles.priorityChipText,
                      selected && styles.priorityChipTextSelected,
                      unavailable && styles.priorityChipTextDisabled,
                    ]}
                  >
                    {value}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Button
          title={editing ? 'Save changes' : 'Add contact'}
          onPress={() => void save()}
          loading={saving}
        />
      </FormModal>

      <FormModal
        visible={deleting !== null}
        title="Remove contact?"
        onClose={() => (deleteSaving ? undefined : setDeleting(null))}
      >
        {deleteError ? <MessageBanner message={deleteError} /> : null}
        <View style={styles.confirmCard}>
          <MaterialCommunityIcons name="account-remove" size={22} color={colors.red} />
          <Text style={styles.confirmText}>
            Remove <Text style={styles.confirmName}>{deleting?.name}</Text> from your trusted
            contacts?
          </Text>
        </View>
        <View style={styles.confirmActions}>
          <Button
            title="Keep contact"
            variant="outline"
            onPress={() => setDeleting(null)}
            disabled={deleteSaving}
            style={styles.confirmButton}
          />
          <Button
            title="Remove"
            variant="primary"
            icon="trash-outline"
            onPress={() => void confirmDelete()}
            loading={deleteSaving}
            style={styles.confirmButton}
          />
        </View>
      </FormModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  headerText: { flex: 1, gap: spacing.xs },
  screenTitle: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  counter: {
    minWidth: 52,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
  },
  counterFull: { backgroundColor: colors.warningSoft },
  counterText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.red,
  },
  counterTextFull: { color: '#8A5A00' },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  loadingText: {
    fontSize: 13.5,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  stateCard: {
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  stateIcon: {
    width: 64,
    height: 64,
    borderRadius: 24,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
    textAlign: 'center',
  },
  stateBody: {
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.textMuted,
    fontFamily: fonts.regular,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md + 2,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
  },
  contactText: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  contactName: {
    flexShrink: 1,
    fontSize: 15.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  priorityTag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.redSoft,
  },
  priorityTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.red,
  },
  contactPhone: {
    fontSize: 13,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  actions: { flexDirection: 'row', gap: spacing.xs },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  addButton: { marginTop: spacing.xs },
  priorityBlock: { gap: spacing.sm },
  phoneStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: -spacing.xs,
  },
  phoneStatusText: {
    fontSize: 12,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  phoneFound: { color: colors.success },
  phoneNotFound: { color: colors.warning },
  priorityLabel: {
    fontSize: 13,
    fontWeight: '600',
    fontFamily: fonts.semibold,
    color: colors.navyMuted,
    letterSpacing: 0.3,
  },
  priorityRow: { flexDirection: 'row', gap: spacing.sm },
  priorityChip: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priorityChipSelected: {
    borderColor: colors.red,
    backgroundColor: colors.red,
  },
  priorityChipDisabled: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    opacity: 0.55,
  },
  priorityChipText: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  priorityChipTextSelected: { color: colors.textOnDark },
  priorityChipTextDisabled: { color: colors.textMuted },
  confirmCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.redSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  confirmText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.navy,
    fontFamily: fonts.regular,
  },
  confirmName: { fontWeight: '700', fontFamily: fonts.bold },
  confirmActions: { flexDirection: 'row', gap: spacing.md },
  confirmButton: { flex: 1 },
});
