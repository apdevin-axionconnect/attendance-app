import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatDistance, WEAK_SIGNAL_ACCURACY_M } from '@/lib/geo';
import type { SiteDistance } from '@/lib/nearest-site';
import { colors, spacing, typography } from '@/theme/tokens';

type SiteStatusCardProps = {
  /** null while the first GPS position is still on its way. */
  nearest: SiteDistance | null;
  accuracyM: number | null;
};

/**
 * Shows the person's site, how far away they are, and whether they are
 * inside its geofence. This is for display only: the server works out the
 * distance again when they clock in.
 */
export function SiteStatusCard({ nearest, accuracyM }: SiteStatusCardProps) {
  if (!nearest) {
    return (
      <Card>
        <View style={styles.finding}>
          <ActivityIndicator color={colors.primary} />
          <Text style={typography.bodyMuted}>Finding your location…</Text>
        </View>
      </Card>
    );
  }

  const hasWeakSignal = accuracyM !== null && accuracyM > WEAK_SIGNAL_ACCURACY_M;

  return (
    <Card>
      <View style={styles.topRow}>
        <View style={styles.siteText}>
          <Text style={typography.caption}>Your site</Text>
          <Text style={typography.heading}>{nearest.site.name}</Text>
        </View>
        <Badge label={nearest.isInside ? 'Inside' : 'Outside'} tone={nearest.isInside ? 'success' : 'warning'} />
      </View>

      <Text style={styles.distance} accessibilityLabel={`${formatDistance(nearest.distanceM)} from the site centre`}>
        {formatDistance(nearest.distanceM)}
      </Text>
      <Text style={typography.caption}>
        from the site centre · allowed within {formatDistance(nearest.site.radius_m)}
      </Text>

      {hasWeakSignal && (
        <Text style={styles.weakSignal}>
          Weak GPS signal (accurate to about {formatDistance(accuracyM)}). Move outdoors or near a window.
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  finding: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  siteText: {
    flex: 1,
    gap: spacing.xs,
  },
  distance: {
    fontSize: 40,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -1,
  },
  weakSignal: {
    ...typography.caption,
    color: colors.warning,
  },
});
