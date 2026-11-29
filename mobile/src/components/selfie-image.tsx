import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { getSessionCookie, selfieUrl } from '@/lib/api';
import { colors, radius } from '@/theme/tokens';

type SelfieImageProps = {
  punchId: string;
};

/**
 * Shows the selfie taken with a punch.
 *
 * Selfies are private. The image address only works with the viewer's
 * session cookie attached, and the server then checks that the viewer is the
 * person in the photo or an admin of their organisation.
 */
export function SelfieImage({ punchId }: SelfieImageProps) {
  const [sessionCookie, setSessionCookie] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    getSessionCookie().then((cookie) => {
      if (isCurrent) setSessionCookie(cookie);
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  if (!sessionCookie) {
    return <View style={styles.image} />;
  }

  return (
    <Image
      source={{ uri: selfieUrl(punchId), headers: { Cookie: sessionCookie } }}
      style={styles.image}
      accessibilityLabel="Selfie taken with this punch"
    />
  );
}

const SELFIE_SIZE = 96;

const styles = StyleSheet.create({
  image: {
    width: SELFIE_SIZE,
    height: SELFIE_SIZE * (4 / 3),
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
});
