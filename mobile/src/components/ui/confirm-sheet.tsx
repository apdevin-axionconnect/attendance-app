import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/theme/tokens';

import { Button } from './button';
import { CONTENT_MAX_WIDTH } from './screen';

type ConfirmSheetProps = {
  isOpen: boolean;
  title: string;
  message: string;
  /** The label of the button that goes ahead, for example "Remove". */
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * "Are you sure?" as a panel that slides up from the bottom of the screen,
 * where the thumb already is. Tapping the dimmed area cancels.
 */
export function ConfirmSheet({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  return (
    <Modal visible={isOpen} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={sheetStyles.backdrop} onPress={onCancel} accessibilityLabel="Close" />
      <ScrollView style={sheetStyles.sheet} contentContainerStyle={sheetStyles.content}>
        <View style={sheetStyles.handle} />
        <Text style={typography.heading} accessibilityRole="header">
          {title}
        </Text>
        <Text style={typography.bodyMuted}>{message}</Text>
        <Button label={confirmLabel} variant="danger" onPress={onConfirm} />
        <Button label={cancelLabel} variant="secondary" onPress={onCancel} />
      </ScrollView>
    </Modal>
  );
}

/** Shared by every bottom sheet in the app, so they all look the same. */
export const sheetStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
  },
  // Used on a ScrollView: with large text a sheet can be taller than the screen.
  sheet: {
    flexGrow: 0,
    maxHeight: '90%',
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    // Pulls the sheet up over the dimmed backdrop so the rounded corners show.
    marginTop: -radius.lg,
  },
  content: {
    gap: spacing.md,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  /** The short grey bar at the top of a sheet. */
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
});
