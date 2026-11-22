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
import { validateEmail } from '../../src/utils/validation';

interface FieldErrors {
  email?: string;
  password?: string;
}

export default function LoginScreen() {
  const login = useAuthStore((state) => state.login);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const nextErrors: FieldErrors = {
      email: validateEmail(email),
      password: password ? undefined : 'Password is required',
    };
    setErrors(nextErrors);
    if (nextErrors.email || nextErrors.password) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await login(email.trim().toLowerCase(), password);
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
          <View style={styles.badge}>
            <Ionicons name="shield-checkmark" size={30} color={colors.textOnDark} />
          </View>
          <Text style={styles.brand}>SheSafe</Text>
          <Text style={styles.tagline}>Your safety, always within reach.</Text>
        </SafeAreaView>
      </LinearGradient>

      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>Sign in to your safety account</Text>
            </View>

            {formError ? <MessageBanner message={formError} /> : null}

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
              returnKeyType="next"
            />
            <Input
              label="Password"
              placeholder="Enter your password"
              value={password}
              onChangeText={setPassword}
              error={errors.password}
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={() => void handleSubmit()}
            />

            <Button
              title="Sign in"
              onPress={() => void handleSubmit()}
              loading={submitting}
              icon="log-in-outline"
            />

            <View style={styles.footer}>
              <Text style={styles.footerText}>New to SheSafe?</Text>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push('/(auth)/register')}
                hitSlop={8}
              >
                <Text style={styles.link}>Create an account</Text>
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
  heroContent: { alignItems: 'center', paddingTop: spacing.xl, gap: spacing.sm },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: 'rgba(228, 0, 43, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(228, 0, 43, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  brand: {
    fontSize: 30,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.textOnDark,
    letterSpacing: 0.8,
  },
  tagline: {
    fontSize: 14,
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
  header: { gap: spacing.xs },
  title: {
    fontSize: 23,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  subtitle: { fontSize: 14, color: colors.textMuted, fontFamily: fonts.regular },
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
