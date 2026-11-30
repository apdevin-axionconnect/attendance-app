import { Ionicons } from '@expo/vector-icons';
import type { Tabs } from 'expo-router';
import { type ComponentProps, useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CONTENT_MAX_WIDTH, TAB_BAR_GAP, TAB_BAR_HEIGHT } from '@/components/ui/screen';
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
  const { width: screenWidth, fontScale } = useWindowDimensions();

  if (isKeyboardOpen) {
    return null;
  }

  const hasRoomForName = canShowActiveName(screenWidth, state.routes.length, fontScale);

  return (
    <View style={[styles.holder, { bottom: insets.bottom + TAB_BAR_GAP }]} pointerEvents="box-none">
      <View style={styles.bar} accessibilityRole="tablist">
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
              style={styles.tab}>
              <View style={[styles.pill, isActive && styles.pillActive]}>
                <Ionicons name={TAB_ICONS[route.name] ?? 'ellipse-outline'} size={22} color={contentColor} />
                {isActive && hasRoomForName && (
                  <Text style={styles.label} numberOfLines={1} maxFontSizeMultiplier={LARGEST_NAME_SCALE}>
                    {title}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Room a tab's name is allowed to take next to its icon, in points, at the normal text size. */
const NAME_WIDTH = 72;
/** The name stops growing at this multiple of the normal size (see maxFontSizeMultiplier on the label). */
const LARGEST_NAME_SCALE = 1.2;

/**
 * Whether the bar is wide enough to spell out the active tab's name while
 * every other tab keeps a full-size touch target. On a narrow phone with
 * five tabs it is not, and the active tab is then a filled circle. Larger
 * system text makes the name wider, so it is counted at the size it will be drawn.
 */
export function canShowActiveName(screenWidth: number, tabCount: number, fontScale: number): boolean {
  const barWidth = Math.min(screenWidth, CONTENT_MAX_WIDTH) - BAR_MARGIN * 2 - BAR_PADDING * 2;
  const widthForOthers = (tabCount - 1) * MIN_TOUCH_SIZE;
  const nameWidth = NAME_WIDTH * Math.min(Math.max(fontScale, 1), LARGEST_NAME_SCALE);
  return barWidth - widthForOthers >= MIN_TOUCH_SIZE + nameWidth;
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
const BAR_MARGIN = spacing.md;

const styles = StyleSheet.create({
  // Spans the screen and centres the bar, so on a tablet the bar does not stretch edge to edge.
  holder: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: BAR_MARGIN,
  },
  bar: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH - BAR_MARGIN * 2,
    height: TAB_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    padding: BAR_PADDING,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...raised,
  },
  // Every tab is a full-size touch target; the visible pill sits inside it.
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    minWidth: MIN_TOUCH_SIZE,
    height: MIN_TOUCH_SIZE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
  },
  pillActive: {
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    backgroundColor: colors.primary,
  },
  label: {
    // If the estimate above is ever wrong, the name is shortened with "…" and the icons stay inside the bar.
    flexShrink: 1,
    fontSize: 14,
    fontFamily: fonts.semibold,
    color: colors.onPrimary,
  },
});
