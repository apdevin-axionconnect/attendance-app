import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { sheetStyles } from '@/components/ui/confirm-sheet';
import { ErrorBanner } from '@/components/ui/error-banner';
import { type Member, resetMemberPhone, updateMember } from '@/lib/api';
import { MEMBER_ROLES, type MemberRole, type MemberStatus, ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/roles';
import { colors, fonts, MIN_TOUCH_SIZE, spacing, typography } from '@/theme/tokens';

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
  // Removing someone is confirmed on a second step of this same sheet.
  const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);

  function handleClose() {
    if (isSaving) {
      return;
    }
    closeSheet();
  }

  function closeSheet() {
    setSaveError(null);
    setIsConfirmingRemoval(false);
    onClose();
  }

  /** For someone with a new phone: the next phone they clock in from becomes theirs. */
  async function resetPhone(memberId: string) {
    setIsSaving(true);
    setSaveError(null);
    try {
      await resetMemberPhone(memberId);
      onChanged();
      closeSheet();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not reset the phone.');
    }
    setIsSaving(false);
  }

  async function saveChange(memberId: string, change: { role?: MemberRole; status?: MemberStatus }) {
    setIsSaving(true);
    setSaveError(null);
    try {
      await updateMember(memberId, change);
      onChanged();
      closeSheet();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the change.');
    }
    setIsSaving(false);
  }

  return (
    <Modal visible={member !== null} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={sheetStyles.backdrop} onPress={handleClose} accessibilityLabel="Close" />

      {member && isConfirmingRemoval && (
        <ScrollView style={sheetStyles.sheet} contentContainerStyle={sheetStyles.content}>
          <View style={sheetStyles.handle} />
          <Text style={typography.heading} accessibilityRole="header">
            Remove {member.full_name}?
          </Text>
          <Text style={typography.bodyMuted}>
            They will lose access to this organisation. You can restore them later.
          </Text>
          <ErrorBanner message={saveError} />
          <Button
            label="Remove from organisation"
            variant="danger"
            onPress={() => saveChange(member.id, { status: 'removed' })}
            loading={isSaving}
          />
          <Button label="Keep" variant="secondary" onPress={() => setIsConfirmingRemoval(false)} disabled={isSaving} />
        </ScrollView>
      )}

      {member && !isConfirmingRemoval && (
        <ScrollView style={sheetStyles.sheet} contentContainerStyle={sheetStyles.content}>
          <View style={sheetStyles.handle} />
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

              {member.has_phone && (
                <>
                  <Text style={typography.caption}>
                    Punches from any phone but their own are flagged. If they have a new phone, reset it.
                  </Text>
                  <Button
                    label="Reset phone"
                    variant="secondary"
                    onPress={() => resetPhone(member.id)}
                    disabled={isSaving}
                  />
                </>
              )}

              <Pressable
                onPress={() => setIsConfirmingRemoval(true)}
                disabled={isSaving}
                accessibilityRole="button"
                style={styles.removeButton}>
                <Ionicons name="person-remove-outline" size={20} color={colors.danger} />
                <Text style={styles.removeLabel}>Remove from organisation</Text>
              </Pressable>
            </>
          )}

          <Button label="Close" variant="secondary" onPress={handleClose} />
        </ScrollView>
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
        color={isSelected ? colors.primary : colors.outline}
      />
      <View style={styles.roleText}>
        <Text style={typography.body}>{ROLE_LABELS[role]}</Text>
        <Text style={typography.caption}>{ROLE_DESCRIPTIONS[role]}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
    fontFamily: fonts.semibold,
    color: colors.danger,
  },
});
