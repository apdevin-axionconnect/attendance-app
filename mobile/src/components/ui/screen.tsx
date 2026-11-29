import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme/tokens';

type ScreenProps = {
  children: ReactNode;
  /** Set on screens inside the tab bar, which already keeps clear of the bottom edge. */
  hasTabBar?: boolean;
  /** Pass both to enable pull-to-refresh. */
  isRefreshing?: boolean;
  onRefresh?: () => void;
};

const ALL_EDGES: Edge[] = ['top', 'bottom', 'left', 'right'];
const EDGES_ABOVE_TAB_BAR: Edge[] = ['top', 'left', 'right'];

/**
 * Page wrapper used by every screen. It keeps content clear of the notch
 * and home bar, moves it above the keyboard, and scrolls on small phones.
 */
export function Screen({ children, hasTabBar = false, isRefreshing = false, onRefresh }: ScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea} edges={hasTabBar ? EDGES_ABOVE_TAB_BAR : ALL_EDGES}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.primary} />
            ) : undefined
          }>
          {children}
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
  content: {
    flexGrow: 1,
    padding: spacing.lg,
    gap: spacing.lg,
  },
});
