import { Ionicons } from '@expo/vector-icons';
import type { Tabs } from 'expo-router';
import { type ComponentProps, useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';

import { TAB_BAR_GAP, TAB_BAR_HEIGHT } from '@/components/ui/screen';
import { colors, fonts, MIN_TOUCH_SIZE, radius, raised, spacing } from '@/theme/tokens';

type IoniconName = keyof typeof Ionicons.glyphMap;

/** What the navigation library hands to a custom tab bar. */
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/** The icon for each tab, by the file name of its screen. */
const TAB_ICONS: Record<string, IoniconName> = {
  index: 'home-outline',
  leave: 'calendar-outline',
  live: 'pulse-outline',
  manage: 'settings-outline',
  profile: 'person-outline',
};

/**
 * The bottom navigation: a rounded bar that floats above the content. The
 * tab you are on is a filled pill showing its name; the others are icons.
 * It steps out of the way while the keyboard is open.
 */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  const isKeyboardOpen = useIsKeyboardOpen();

  if (isKeyboardOpen) {
    return null;
  }

  return (
    <View style={[styles.bar, { bottom: insets.bottom + TAB_BAR_GAP }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const isActive = state.index === index;
        const title = descriptors[route.key].options.title ?? route.name;
        const contentColor = isActive ? colors.onPrimary : colors.textMuted;

        function handlePress() {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!isActive && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        }

        return (
          <Pressable
            key={route.key}
            onPress={handlePress}
            accessibilityRole="tab"
            accessibilityLabel={title}
            accessibilityState={{ selected: isActive }}
            style={[styles.tab, isActive && styles.tabActive]}>
            <Ionicons name={TAB_ICONS[route.name] ?? 'ellipse-outline'} size={22} color={contentColor} />
            {isActive && <Text style={styles.label}>{title}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

function useIsKeyboardOpen(): boolean {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setIsOpen(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setIsOpen(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return isOpen;
}

const BAR_PADDING = (TAB_BAR_HEIGHT - MIN_TOUCH_SIZE) / 2;

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    height: TAB_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    padding: BAR_PADDING,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...raised,
  },
  // Tabs share the width equally; the active one takes the room its name needs.
  tab: {
    flex: 1,
    height: MIN_TOUCH_SIZE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
  },
  tabActive: {
    flex: 0,
    flexShrink: 0,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primary,
  },
  label: {
    fontSize: 14,
    fontFamily: fonts.semibold,
    color: colors.onPrimary,
  },
});
