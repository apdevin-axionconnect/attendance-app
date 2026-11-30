import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import ShiftDetailScreen from '@/app/(app)/shift/[shiftId]';
import { assignMembersToShift, fetchShiftDetail, setShiftAssignment, type ShiftDetail } from '@/lib/api';

jest.mock('@/lib/api', () => ({
  assignMembersToShift: jest.fn(),
  fetchShiftDetail: jest.fn(),
  setShiftAssignment: jest.fn(),
}));

const DAY_SHIFT = {
  id: 'shift-1',
  name: 'Day',
  start_time: '09:00',
  end_time: '17:00',
  grace_minutes: 10,
  members: [
    { membership_id: 'm1', full_name: 'Asha Rao', role: 'admin', is_assigned: true },
    { membership_id: 'm2', full_name: 'Bilal Khan', role: 'staff', is_assigned: false },
    { membership_id: 'm3', full_name: 'Sam Kumar', role: 'staff', is_assigned: false },
  ],
} as ShiftDetail;

async function renderShift(shift: ShiftDetail = DAY_SHIFT) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ shiftId: 'shift-1' });
  jest.mocked(fetchShiftDetail).mockResolvedValue(shift);
  await render(<ShiftDetailScreen />);
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(assignMembersToShift).mockResolvedValue({ moved: 2 });
  jest.mocked(setShiftAssignment).mockResolvedValue(undefined);
});

describe('a shift and who works it', () => {
  test('"Put everyone on this shift" sends only the people who are not on it yet, in one request', async () => {
    await renderShift();

    await fireEvent.press(screen.getByRole('button', { name: 'Put everyone on this shift' }));

    await waitFor(() => expect(assignMembersToShift).toHaveBeenCalledTimes(1));
    expect(assignMembersToShift).toHaveBeenCalledWith('shift-1', ['m2', 'm3']);
    expect(setShiftAssignment).not.toHaveBeenCalled();
  });

  test('when everyone is already on the shift, the button is not offered', async () => {
    const full = { ...DAY_SHIFT, members: DAY_SHIFT.members.map((member) => ({ ...member, is_assigned: true })) };
    await renderShift(full as ShiftDetail);

    expect(screen.queryByRole('button', { name: 'Put everyone on this shift' })).toBeNull();
  });

  test('one person can still be switched on by themselves', async () => {
    await renderShift();

    await fireEvent(screen.getByLabelText('Bilal Khan works the Day shift'), 'valueChange', true);

    await waitFor(() => expect(setShiftAssignment).toHaveBeenCalledWith('shift-1', 'm2', true));
  });
});
