import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { brandGradient, colors, fonts, radius, spacing } from '@/theme/tokens';

type AuthHeaderProps = {
  title: string;
  subtitle: string;
};

/**
 * The band of brand colour at the top of the sign-in and sign-up screens,
 * with the app mark, a title and one line of explanation. It is passed to
 * Screen as its `banner`, and the form sits on a sheet that overlaps it.
 */
export function AuthHeader({ title, subtitle }: AuthHeaderProps) {
  return (
    <SafeAreaView edges={['top']} style={styles.band}>
      {/* The band is dark in both looks, so the clock and battery icons are light. */}
      <StatusBar style="light" />
      <View style={styles.content}>
        <View style={styles.mark} accessible={false}>
          <Ionicons name="time-outline" size={30} color={colors.onImage} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
    </SafeAreaView>
  );
}

const MARK_SIZE = 56;

const styles = StyleSheet.create({
  band: {
    // The plain colour shows on any phone that cannot draw the gradient.
    backgroundColor: colors.brandBand,
    backgroundImage: brandGradient,
  },
  content: {
    gap: spacing.sm,
    padding: spacing.lg,
    paddingTop: spacing.xl,
    // Extra room at the bottom, because the form sheet overlaps the band.
    paddingBottom: spacing.xl + radius.lg,
  },
  mark: {
    width: MARK_SIZE,
    height: MARK_SIZE,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.onImageSoft,
    backgroundColor: colors.onImageFaint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 28,
    fontFamily: fonts.bold,
    letterSpacing: -0.5,
    color: colors.onImage,
  },
  subtitle: {
    fontSize: 16,
    fontFamily: fonts.regular,
    color: colors.onImageSoft,
  },
});
