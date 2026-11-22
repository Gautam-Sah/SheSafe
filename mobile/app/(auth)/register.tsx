import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import { MessageBanner } from '../../src/components/MessageBanner';
import { colors, fonts, radius, shadow, spacing } from '../../src/constants/theme';
import { useAuthStore } from '../../src/store/authStore';
import { getApiErrorMessage } from '../../src/utils/errors';
import {
  normalizePhone,
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
  validatePhone,
} from '../../src/utils/validation';

interface FieldErrors {
  name?: string;
  email?: string;
  phone?: string;
  password?: string;
  confirmPassword?: string;
}

export default function RegisterScreen() {
  const register = useAuthStore((state) => state.register);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const nextErrors: FieldErrors = {
      name: validateName(name),
      email: validateEmail(email),
      phone: validatePhone(phone),
      password: validatePassword(password),
      confirmPassword: validateConfirmPassword(password, confirmPassword),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: normalizePhone(phone),
        password,
        confirmPassword,
      });
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <LinearGradient
        colors={[colors.navy, colors.navySoft, '#080F24']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <SafeAreaView edges={['top']} style={styles.heroContent}>
          <View style={styles.heroRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to sign in"
              onPress={() => router.back()}
              hitSlop={12}
              style={styles.backButton}
            >
              <Ionicons name="chevron-back" size={22} color={colors.textOnDark} />
            </Pressable>
            <View style={styles.badge}>
              <Ionicons name="person-add" size={24} color={colors.textOnDark} />
            </View>
          </View>
          <Text style={styles.brand}>Create your account</Text>
          <Text style={styles.tagline}>
            Trusted contacts and emergency tools, in one safe place.
          </Text>
        </SafeAreaView>
      </LinearGradient>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.card}>
            {formError ? <MessageBanner message={formError} /> : null}

            <Input
              label="Full name"
              placeholder="Asha Rao"
              value={name}
              onChangeText={setName}
              error={errors.name}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
            />
            <Input
              label="Email address"
              placeholder="you@example.com"
              value={email}
              onChangeText={setEmail}
              error={errors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
            />
            <Input
              label="Phone number"
              placeholder="+91 98765 43210"
              value={phone}
              onChangeText={setPhone}
              error={errors.phone}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              helper="Used to verify access to shared emergencies."
            />
            <Input
              label="Password"
              placeholder="At least 8 characters"
              value={password}
              onChangeText={setPassword}
              error={errors.password}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              helper="Include at least one letter and one number."
            />
            <Input
              label="Confirm password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              error={errors.confirmPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              onSubmitEditing={() => void handleSubmit()}
            />

            <Button
              title="Create account"
              onPress={() => void handleSubmit()}
              loading={submitting}
              icon="shield-checkmark-outline"
            />

            <View style={styles.footer}>
              <Text style={styles.footerText}>Already registered?</Text>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.back()}
                hitSlop={8}
              >
                <Text style={styles.link}>Sign in</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  hero: {
    paddingBottom: spacing.xxl + spacing.lg,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  heroContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: 'rgba(228, 0, 43, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(228, 0, 43, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
    marginTop: spacing.sm,
  },
  tagline: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(248, 250, 255, 0.72)',
    fontFamily: fonts.regular,
  },
  scroll: { flexGrow: 1, paddingHorizontal: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.lg,
    marginTop: -(spacing.xxl + spacing.sm),
    marginBottom: spacing.xxl,
    ...shadow.card,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  footerText: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.regular },
  link: {
    color: colors.red,
    fontSize: 14,
    fontWeight: '700',
    fontFamily: fonts.bold,
  },
});
