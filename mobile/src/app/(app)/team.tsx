import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BackButton } from '@/components/back-button';
import { MemberActionsSheet } from '@/components/member-actions-sheet';
import { RoleBadge } from '@/components/role-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { ErrorBanner } from '@/components/ui/error-banner';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchMembers, type Member, rotateInviteCode } from '@/lib/api';
import { useCurrentMembership, useMembership } from '@/lib/membership-context';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, fonts, MIN_TOUCH_SIZE, spacing, typography } from '@/theme/tokens';

/** Admin and manager screen: the invite code and everyone in the organisation. */
export default function TeamScreen() {
  const membership = useCurrentMembership();
  const { data: members, error, isLoading, reload } = useAsyncData(fetchMembers);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const { reloadMembership } = useMembership();
  const [isChangingCode, setIsChangingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [isConfirmingNewCode, setIsConfirmingNewCode] = useState(false);

  // Only admins may change members; managers can look but not edit.
  const canEditMembers = membership.role === 'admin';

  async function handleRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  async function changeCode() {
    setIsChangingCode(true);
    setCodeError(null);
    try {
      await rotateInviteCode();
      // The code is part of the membership, so reloading that shows the new one.
      await reloadMembership();
    } catch (failure) {
      setCodeError(failure instanceof Error ? failure.message : 'Could not change the code.');
    }
    setIsChangingCode(false);
  }

  function handleShareCode() {
    Share.share({
      message: `Join ${membership.org_name} on Attendance with invite code ${membership.invite_code}`,
    });
  }

  return (
    <Screen isRefreshing={isRefreshing} onRefresh={handleRefresh}>
      <BackButton />
      <ScreenTitle title="Team" />

      <Card>
        <Text style={typography.caption}>Invite code</Text>
        <Text style={styles.inviteCode} selectable accessibilityLabel={`Invite code ${membership.invite_code}`}>
          {membership.invite_code}
        </Text>
        <Text style={typography.bodyMuted}>Staff enter this code after signing up to join your organisation.</Text>
        <ErrorBanner message={codeError} />
        <Button label="Share code" onPress={handleShareCode} />
        {canEditMembers && (
          <Button
            label="Replace with a new code"
            variant="secondary"
            onPress={() => setIsConfirmingNewCode(true)}
            loading={isChangingCode}
          />
        )}
      </Card>

      <Text style={typography.heading}>Members{members ? ` (${members.length})` : ''}</Text>

      <LoadState isLoading={isLoading} error={error} onRetry={reload} />

      {members && (
        <Card>
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isMe={member.id === membership.id}
              // You cannot change yourself, so an organisation always keeps an admin.
              onPress={canEditMembers && member.id !== membership.id ? () => setSelectedMember(member) : null}
            />
          ))}
        </Card>
      )}

      <MemberActionsSheet member={selectedMember} onClose={() => setSelectedMember(null)} onChanged={reload} />

      <ConfirmSheet
        isOpen={isConfirmingNewCode}
        title="Replace the invite code?"
        message="The current code stops working at once. Do this after removing someone who knows it."
        confirmLabel="Replace code"
        onCancel={() => setIsConfirmingNewCode(false)}
        onConfirm={() => {
          setIsConfirmingNewCode(false);
          changeCode();
        }}
      />
    </Screen>
  );
}

type MemberRowProps = {
  member: Member;
  isMe: boolean;
  /** null when this row cannot be edited by the current user. */
  onPress: (() => void) | null;
};

function MemberRow({ member, isMe, onPress }: MemberRowProps) {
  const name = isMe ? `${member.full_name} (you)` : member.full_name;

  return (
    <Pressable
      onPress={onPress ?? undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityHint={onPress ? 'Opens role and removal options' : undefined}
      style={styles.memberRow}>
      <Avatar fullName={member.full_name} />
      <View style={styles.memberText}>
        <Text style={typography.body}>{name}</Text>
        {member.status === 'removed' ? <Badge label="Removed" tone="danger" /> : <RoleBadge role={member.role} />}
      </View>
      {onPress && <Ionicons name="chevron-forward" size={20} color={colors.placeholder} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  inviteCode: {
    fontSize: 32,
    fontFamily: fonts.bold,
    letterSpacing: 4,
    color: colors.primary,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: MIN_TOUCH_SIZE,
  },
  memberText: {
    flex: 1,
    gap: spacing.xs,
  },
});
