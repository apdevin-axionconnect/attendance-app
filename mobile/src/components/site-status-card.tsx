import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { formatDistance, WEAK_SIGNAL_ACCURACY_M } from '@/lib/geo';
import type { SiteDistance } from '@/lib/nearest-site';
import { colors, fonts, spacing, typography } from '@/theme/tokens';

type SiteStatusCardProps = {
  /** null while the first GPS position is still on its way. */
  nearest: SiteDistance | null;
  accuracyM: number | null;
};

/**
 * Shows the person's site as a radar: a filled circle for the allowed area
 * and a dot for the person, so "am I inside?" is answered at a glance. This
 * is for display only: the server works out the distance again when they
 * clock in.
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
  const distance = formatDistance(nearest.distanceM);

  return (
    <Card>
      <View style={styles.topRow}>
        <View style={styles.siteText}>
          <Text style={typography.caption}>Your site</Text>
          <Text style={typography.heading}>{nearest.site.name}</Text>
        </View>
        <Badge label={nearest.isInside ? 'Inside' : 'Outside'} tone={nearest.isInside ? 'success' : 'warning'} />
      </View>

      <View style={styles.radar} accessible={false}>
        <View style={styles.allowedArea}>
          <Ionicons name="location" size={22} color={colors.primary} />
        </View>
        <View
          style={[
            styles.person,
            nearest.isInside ? styles.personInside : styles.personOutside,
            personPosition(nearest.distanceM, nearest.site.radius_m),
          ]}
        />
      </View>

      <View style={styles.reading}>
        <Text style={styles.distance} accessibilityLabel={`${distance} from the site centre`}>
          {distance}
        </Text>
        <Text style={typography.caption}>
          from the site centre · allowed within {formatDistance(nearest.site.radius_m)}
        </Text>
      </View>

      {hasWeakSignal && (
        <Text style={styles.weakSignal}>
          Weak GPS signal (accurate to about {formatDistance(accuracyM)}). Move outdoors or near a window.
        </Text>
      )}
    </Card>
  );
}

const RADAR_SIZE = 168;
const ALLOWED_AREA_SIZE = 104;
const PERSON_SIZE = 18;

/**
 * Where to draw the person's dot. The radar shows how far away they are,
 * not in which direction, so the dot always sits on the same diagonal: at
 * the centre when standing on the site, on the edge of the filled circle
 * at exactly the allowed distance, and no further out than the outer ring.
 */
function personPosition(distanceM: number, allowedRadiusM: number) {
  const shareOfAllowed = allowedRadiusM > 0 ? distanceM / allowedRadiusM : 0;
  const fromCentre = Math.min(shareOfAllowed * (ALLOWED_AREA_SIZE / 2), RADAR_SIZE / 2 - PERSON_SIZE / 2);
  const alongEachAxis = fromCentre * Math.SQRT1_2;
  const centre = RADAR_SIZE / 2 - PERSON_SIZE / 2;
  return { left: centre + alongEachAxis, top: centre - alongEachAxis };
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
  radar: {
    alignSelf: 'center',
    width: RADAR_SIZE,
    height: RADAR_SIZE,
    borderRadius: RADAR_SIZE / 2,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allowedArea: {
    width: ALLOWED_AREA_SIZE,
    height: ALLOWED_AREA_SIZE,
    borderRadius: ALLOWED_AREA_SIZE / 2,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  person: {
    position: 'absolute',
    width: PERSON_SIZE,
    height: PERSON_SIZE,
    borderRadius: PERSON_SIZE / 2,
    borderWidth: 3,
    borderColor: colors.surface,
  },
  personInside: {
    backgroundColor: colors.success,
  },
  personOutside: {
    backgroundColor: colors.warning,
  },
  reading: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  distance: {
    fontSize: 32,
    fontFamily: fonts.bold,
    color: colors.text,
    letterSpacing: -1,
  },
  weakSignal: {
    ...typography.caption,
    color: colors.warning,
  },
});
