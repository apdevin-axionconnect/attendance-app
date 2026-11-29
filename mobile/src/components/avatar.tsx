import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, typography } from '@/theme/tokens';

type AvatarProps = {
  fullName: string;
};

const AVATAR_SIZE = 48;

/** Round badge with a person's initials, shown next to their name. */
export function Avatar({ fullName }: AvatarProps) {
  return (
    <View style={styles.avatar} accessible={false}>
      <Text style={styles.initials}>{initialsOf(fullName)}</Text>
    </View>
  );
}

/** "Asha Rao" -> "AR". Uses the first letter of the first two words. */
function initialsOf(fullName: string): string {
  const words = fullName.split(' ').filter((word) => word.length > 0);
  const firstLetters = words.slice(0, 2).map((word) => word[0].toUpperCase());
  return firstLetters.join('');
}

const styles = StyleSheet.create({
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    ...typography.heading,
    color: colors.primary,
  },
});
