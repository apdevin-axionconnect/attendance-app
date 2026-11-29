import { Linking, Text } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { LiveLocation } from '@/lib/use-live-location';
import { typography } from '@/theme/tokens';

type LocationProblemProps = {
  location: LiveLocation;
  onRetry: () => void;
};

/**
 * Explains why the app has no GPS position and what the user can do about
 * it. Renders nothing while the position is loading or ready.
 */
export function LocationProblem({ location, onRetry }: LocationProblemProps) {
  if (location.status === 'permission-denied') {
    return (
      <Card>
        <Text style={typography.heading}>Location access is off</Text>
        <Text style={typography.bodyMuted}>
          Attendance needs your location to check that you are at your work site. It is only used while the
          app is open.
        </Text>
        {location.canAskAgain ? (
          <Button label="Allow location" onPress={onRetry} />
        ) : (
          <Button label="Open phone settings" onPress={() => Linking.openSettings()} />
        )}
      </Card>
    );
  }

  if (location.status === 'gps-off') {
    return (
      <Card>
        <Text style={typography.heading}>Location is switched off</Text>
        <Text style={typography.bodyMuted}>
          Turn on Location in your phone&apos;s quick settings, then try again.
        </Text>
        <Button label="Try again" onPress={onRetry} />
      </Card>
    );
  }

  return null;
}
