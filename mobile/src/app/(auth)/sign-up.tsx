import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthHeader } from '@/components/auth-header';
import { Button } from '@/components/ui/button';
import { ErrorBanner } from '@/components/ui/error-banner';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { authClient, describeAuthError } from '@/lib/auth-client';
import { MIN_PASSWORD_LENGTH, validateEmail, validateFullName, validatePassword } from '@/lib/validation';
import { colors, fonts, spacing, typography } from '@/theme/tokens';

export default function SignUpScreen() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullNameError, setFullNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSignUp() {
    const newFullNameError = validateFullName(fullName);
    const newEmailError = validateEmail(email);
    const newPasswordError = validatePassword(password);
    setFullNameError(newFullNameError);
    setEmailError(newEmailError);
    setPasswordError(newPasswordError);
    setFormError(null);
    if (newFullNameError || newEmailError || newPasswordError) {
      return;
    }

    setIsSubmitting(true);
    // The name is saved on the login record, and a database trigger copies
    // it into the profiles table (see handle_new_user in db/schema.sql).
    const { error } = await authClient.signUp.email({
      name: fullName.trim(),
      email: email.trim(),
      password,
    });
    setIsSubmitting(false);

    // On success the new account is signed in straight away, and the route
    // guard in app/_layout.tsx opens the home screen.
    if (error) {
      setFormError(describeAuthError(error));
    }
  }

  return (
    <Screen banner={<AuthHeader title="Create your account" subtitle="It takes less than a minute." />}>

      <View style={styles.form}>
        <ErrorBanner message={formError} />
        <TextField
          label="Full name"
          value={fullName}
          onChangeText={setFullName}
          error={fullNameError}
          placeholder="Asha Rao"
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
        />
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
          placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
          isPassword
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={handleSignUp}
        />
        <Button label="Create account" onPress={handleSignUp} loading={isSubmitting} />
      </View>

      <View style={styles.footer}>
        <Text style={typography.bodyMuted}>Already have an account?</Text>
        <Link href="/sign-in" style={styles.link} accessibilityRole="link">
          Sign in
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
