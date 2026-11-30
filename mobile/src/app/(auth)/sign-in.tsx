import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthHeader } from '@/components/auth-header';
import { Button } from '@/components/ui/button';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { authClient, describeAuthError } from '@/lib/auth-client';
import { validateEmail } from '@/lib/validation';
import { colors, fonts, spacing, typography } from '@/theme/tokens';

export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSignIn() {
    const newEmailError = validateEmail(email);
    const newPasswordError = password.length === 0 ? 'Enter your password.' : null;
    setEmailError(newEmailError);
    setPasswordError(newPasswordError);
    setFormError(null);
    if (newEmailError || newPasswordError) {
      return;
    }

    setIsSubmitting(true);
    const { error } = await authClient.signIn.email({ email: email.trim(), password });
    setIsSubmitting(false);

    // On success there is nothing to do here: the session changes and the
    // route guard in app/_layout.tsx opens the home screen.
    if (error) {
      setFormError(describeAuthError(error));
    }
  }

  return (
    <Screen banner={<AuthHeader title="Welcome back" subtitle="Sign in to clock in and see your attendance." />}>

      <View style={styles.form}>
        <ErrorBanner message={formError} />
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={emailError}
          placeholder="name@company.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          error={passwordError}
          placeholder="Your password"
          isPassword
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={handleSignIn}
        />
        <Button label="Sign in" onPress={handleSignIn} loading={isSubmitting} />
      </View>

      <View style={styles.footer}>
        <Text style={typography.bodyMuted}>New here?</Text>
        <Link href="/sign-up" style={styles.link} accessibilityRole="link">
          Create an account
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
  },
  link: {
    ...typography.body,
    fontFamily: fonts.semibold,
    color: colors.primary,
  },
});
