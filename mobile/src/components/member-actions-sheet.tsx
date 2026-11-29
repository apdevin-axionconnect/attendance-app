import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { ErrorBanner } from '@/components/ui/error-banner';
import { type Member, updateMember } from '@/lib/api';
import { MEMBER_ROLES, type MemberRole, type MemberStatus, ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/roles';
import { colors, MIN_TOUCH_SIZE, radius, spacing, typography } from '@/theme/tokens';

type MemberActionsSheetProps = {
  /** The member being managed, or null when the sheet is closed. */
  member: Member | null;
  onClose: () => void;
  /** Called after a change was saved, so the list can refresh. */
  onChanged: () => void;
};

/**
 * Bottom sheet where an admin changes one member's role, removes them
 * from the organisation, or restores them.
 */
export function MemberActionsSheet({ member, onClose, onChanged }: MemberActionsSheetProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  function handleClose() {
    setSaveError(null);
    onClose();
  }

  async function saveChange(memberId: string, change: { role?: MemberRole; status?: MemberStatus }) {
    setIsSaving(true);
    setSaveError(null);
    try {
      await updateMember(memberId, change);
      onChanged();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the change.');
    }
    setIsSaving(false);
  }

  function confirmRemoval(memberToRemove: Member) {
    Alert.alert(
      `Remove ${memberToRemove.full_name}?`,
      'They will lose access to this organisation. You can restore them later.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => saveChange(memberToRemove.id, { status: 'removed' }),
        },
      ],
    );
  }

  return (
    <Modal visible={member !== null} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose} accessibilityLabel="Close" />

      {member && (
        <View style={styles.sheet}>
          <View style={styles.titleRow}>
            <Text style={[typography.heading, styles.title]}>{member.full_name}</Text>
            {isSaving && <ActivityIndicator color={colors.primary} />}
          </View>

          <ErrorBanner message={saveError} />

          {member.status === 'removed' ? (
            <>
              <Text style={typography.bodyMuted}>This person was removed from the organisation.</Text>
              <Button
                label="Restore member"
                onPress={() => saveChange(member.id, { status: 'active' })}
                loading={isSaving}
              />
            </>
          ) : (
            <>
              <Text style={typography.label}>Role</Text>
              <View accessibilityRole="radiogroup">
                {MEMBER_ROLES.map((role) => (
                  <RoleOption
                    key={role}
                    role={role}
                    isSelected={member.role === role}
                    disabled={isSaving}
                    onPress={() => saveChange(member.id, { role })}
                  />
                ))}
              </View>

              <Pressable
                onPress={() => confirmRemoval(member)}
                disabled={isSaving}
                accessibilityRole="button"
                style={styles.removeButton}>
                <Ionicons name="person-remove-outline" size={20} color={colors.danger} />
                <Text style={styles.removeLabel}>Remove from organisation</Text>
              </Pressable>
            </>
          )}

          <Button label="Close" variant="secondary" onPress={handleClose} />
        </View>
      )}
    </Modal>
  );
}

type RoleOptionProps = {
  role: MemberRole;
  isSelected: boolean;
  disabled: boolean;
  onPress: () => void;
};

function RoleOption({ role, isSelected, disabled, onPress }: RoleOptionProps) {
  return (
    <Pressable
      onPress={onPress}
      // Tapping the role the member already has would change nothing.
      disabled={disabled || isSelected}
      accessibilityRole="radio"
      accessibilityState={{ checked: isSelected, disabled }}
      accessibilityLabel={`${ROLE_LABELS[role]}. ${ROLE_DESCRIPTIONS[role]}`}
      style={styles.roleOption}>
      <Ionicons
        name={isSelected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={isSelected ? colors.primary : colors.placeholder}
      />
      <View style={styles.roleText}>
        <Text style={typography.body}>{ROLE_LABELS[role]}</Text>
        <Text style={typography.caption}>{ROLE_DESCRIPTIONS[role]}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
  },
  sheet: {
    gap: spacing.md,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    // Pulls the sheet up over the dimmed backdrop so the rounded corners show.
    marginTop: -radius.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  title: {
    flex: 1,
  },
  roleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH_SIZE + spacing.sm,
  },
  roleText: {
    flex: 1,
  },
  removeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH_SIZE,
  },
  removeLabel: {
    ...typography.body,
    fontWeight: '600',
    color: colors.danger,
  },
});
