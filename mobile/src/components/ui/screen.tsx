import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/theme/tokens';

type ScreenProps = {
  children: ReactNode;
  /** Set on screens inside the tabs, so the last content can scroll clear of the floating tab bar. */
  hasTabBar?: boolean;
  /**
   * A full-width band shown above the content, edge to edge and up under
   * the status bar. The content then sits on a rounded sheet that overlaps it.
   */
  banner?: ReactNode;
  /** Pass both to enable pull-to-refresh. */
  isRefreshing?: boolean;
  onRefresh?: () => void;
};

const ALL_EDGES: Edge[] = ['top', 'bottom', 'left', 'right'];
const EDGES_BELOW_BANNER: Edge[] = ['bottom', 'left', 'right'];

/** The widest the content gets. On a tablet it sits in a centred column instead of stretching. */
export const CONTENT_MAX_WIDTH = 560;

/** Room kept free at the bottom of tab screens: the floating bar plus the gap under it. */
export const TAB_BAR_HEIGHT = 64;
export const TAB_BAR_GAP = spacing.sm;

/**
 * Page wrapper used by every screen. It keeps content clear of the notch
 * and home bar, moves it above the keyboard, and scrolls on small phones.
 */
export function Screen({ children, hasTabBar = false, banner, isRefreshing = false, onRefresh }: ScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea} edges={banner ? EDGES_BELOW_BANNER : ALL_EDGES}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.primary} />
            ) : undefined
          }>
          {banner}
          <View style={[styles.content, banner ? styles.sheet : null, hasTabBar && styles.aboveTabBar]}>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  fill: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    padding: spacing.lg,
    gap: spacing.lg,
  },
  sheet: {
    marginTop: -radius.lg,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: colors.background,
  },
  aboveTabBar: {
    paddingBottom: spacing.lg + TAB_BAR_HEIGHT + TAB_BAR_GAP,
  },
});
