import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';

import { type Member, resetMemberPhone, updateMember, type WeekDay } from '@/lib/api';

import { dragOutcome } from '@/lib/use-drag-to-trigger';

import { canShowActiveName } from './floating-tab-bar';
import { MemberActionsSheet } from './member-actions-sheet';
import { SlideToConfirm } from './slide-to-confirm';
import { CodeField } from './ui/code-field';
import { ConfirmSheet } from './ui/confirm-sheet';
import { DateRangeCalendar, weeksOf } from './ui/date-range-calendar';
import { WeekHoursCard } from './week-hours-card';

jest.mock('@/lib/api', () => ({ updateMember: jest.fn(), resetMemberPhone: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

describe('the floating tab bar', () => {
  test('the active tab is named only when the other tabs still get a full-size touch target', () => {
    // Staff have three tabs: there is room on the narrowest phone.
    expect(canShowActiveName(320, 3, 1)).toBe(true);
    // Admins have five: no room at 320, just enough at 360.
    expect(canShowActiveName(320, 5, 1)).toBe(false);
    expect(canShowActiveName(360, 5, 1)).toBe(true);
    expect(canShowActiveName(390, 5, 1)).toBe(true);
  });

  test('large system text takes the name away sooner, so icons are never pushed off the bar', () => {
    expect(canShowActiveName(360, 5, 1.2)).toBe(false);
    expect(canShowActiveName(360, 5, 2)).toBe(false);
    expect(canShowActiveName(390, 5, 2)).toBe(true);
  });
});

describe('MemberActionsSheet', () => {
  const MEMBER = { id: 'm2', full_name: 'Bilal Khan', role: 'staff', status: 'active' } as Member;

  test('while a change is being saved the sheet cannot be closed, so it can never close on someone else', async () => {
    let finishSaving = () => {};
    jest.mocked(updateMember).mockReturnValue(new Promise<void>((resolve) => (finishSaving = resolve)));
    const onClose = jest.fn();
    await render(<MemberActionsSheet member={MEMBER} onClose={onClose} onChanged={jest.fn()} />);

    const choosing = fireEvent.press(screen.getByLabelText('Manager.', { exact: false }));
    // Wait until the sheet shows it is saving (the other roles go grey), then try to close it.
    await waitFor(() => expect(screen.getByLabelText('Admin.', { exact: false })).toBeDisabled());
    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();

    finishSaving();
    await choosing;
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  test('Reset phone is not offered for someone whose phone is not remembered yet', async () => {
    await render(<MemberActionsSheet member={MEMBER} onClose={jest.fn()} onChanged={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'Reset phone' })).toBeNull();
  });

  test('Reset phone forgets the remembered phone and refreshes the list', async () => {
    jest.mocked(resetMemberPhone).mockResolvedValue(undefined);
    const onChanged = jest.fn();
    await render(<MemberActionsSheet member={{ ...MEMBER, has_phone: true }} onClose={jest.fn()} onChanged={onChanged} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Reset phone' }));

    await waitFor(() => expect(resetMemberPhone).toHaveBeenCalledWith('m2'));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  test('removing someone is confirmed on a second step, and Keep goes back', async () => {
    jest.mocked(updateMember).mockResolvedValue(undefined);
    await render(<MemberActionsSheet member={MEMBER} onClose={jest.fn()} onChanged={jest.fn()} />);

    await fireEvent.press(screen.getByText('Remove from organisation'));
    expect(screen.getByText('Remove Bilal Khan?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep' }));

    expect(screen.queryByText('Remove Bilal Khan?')).toBeNull();
    expect(updateMember).not.toHaveBeenCalled();
  });
});

describe('SlideToConfirm', () => {
  function activate() {
    return fireEvent(screen.getByRole('button', { name: 'Clock in' }), 'accessibilityAction', {
      nativeEvent: { actionName: 'activate' },
    });
  }

  test('a screen reader can confirm it without sliding', async () => {
    const onConfirm = jest.fn();
    await render(<SlideToConfirm label="Clock in" onConfirm={onConfirm} />);

    await activate();

    expect(screen.getByText('Slide to clock in')).toBeOnTheScreen();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test('while disabled or saving it does nothing', async () => {
    const onConfirm = jest.fn();
    await render(<SlideToConfirm label="Clock in" onConfirm={onConfirm} loading />);

    await activate();

    expect(screen.getByRole('button', { name: 'Clock in' })).toBeBusy();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('how far a slide must go', () => {
  test('letting go short of the end does nothing; going nearly all the way confirms', () => {
    expect(dragOutcome(160, { maxLeft: 0, maxRight: 200 })).toBeNull();
    expect(dragOutcome(170, { maxLeft: 0, maxRight: 200 })).toBe('right');
  });

  test('a side that is switched off never triggers, however far the finger moves', () => {
    expect(dragOutcome(-500, { maxLeft: 0, maxRight: 200 })).toBeNull();
    expect(dragOutcome(-100, { maxLeft: 112, maxRight: 112 })).toBe('left');
    expect(dragOutcome(500, { maxLeft: 0, maxRight: 0 })).toBeNull();
  });
});

describe('ConfirmSheet', () => {
  test('the two buttons call confirm and cancel', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    await render(
      <ConfirmSheet
        isOpen
        title="Replace the invite code?"
        message="The current code stops working at once."
        confirmLabel="Replace code"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Replace code' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('Replace the invite code?')).toBeOnTheScreen();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('DateRangeCalendar', () => {
  /** Holds the range the way the Leave screen does, and reports each change. */
  function CalendarWithState({ onChange }: { onChange: (start: string, end: string) => void }) {
    const [range, setRange] = useState({ start: '2026-11-18', end: '2026-11-18' });
    return (
      <DateRangeCalendar
        startDate={range.start}
        endDate={range.end}
        minimumDate="2026-11-10"
        onChange={(start, end) => {
          setRange({ start, end });
          onChange(start, end);
        }}
      />
    );
  }

  test('a month is laid out Monday first, with blanks around it', () => {
    const weeks = weeksOf('2026-11');

    // 1 November 2026 is a Sunday, so it is the last place of the first row.
    expect(weeks[0]).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(weeks[1][0]).toBe('2026-11-02');
    expect(weeks.at(-1)).toEqual(['2026-11-30', null, null, null, null, null, null]);
  });

  test('the first tap picks the first day and the second tap the last', async () => {
    const onChange = jest.fn();
    await render(<CalendarWithState onChange={onChange} />);

    await fireEvent.press(screen.getByRole('button', { name: '2026-11-18' }));
    await fireEvent.press(screen.getByRole('button', { name: '2026-11-20' }));

    expect(onChange).toHaveBeenNthCalledWith(1, '2026-11-18', '2026-11-18');
    expect(onChange).toHaveBeenNthCalledWith(2, '2026-11-18', '2026-11-20');
    expect(screen.getByRole('button', { name: '2026-11-19' })).toBeSelected();
  });

  test('a second tap before the first day starts a new range instead of a backwards one', async () => {
    const onChange = jest.fn();
    await render(<CalendarWithState onChange={onChange} />);

    await fireEvent.press(screen.getByRole('button', { name: '2026-11-18' }));
    await fireEvent.press(screen.getByRole('button', { name: '2026-11-12' }));

    expect(onChange).toHaveBeenLastCalledWith('2026-11-12', '2026-11-12');
  });

  test('days before the earliest allowed day cannot be picked', async () => {
    await render(<CalendarWithState onChange={jest.fn()} />);

    expect(screen.getByRole('button', { name: '2026-11-09' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
  });
});

describe('WeekHoursCard', () => {
  const WEEK: WeekDay[] = [
    { work_date: '2026-11-23', worked_minutes: 480 },
    { work_date: '2026-11-24', worked_minutes: 450 },
    // Wednesday the 25th is today in the first test. The server has no figure for it yet.
    { work_date: '2026-11-25', worked_minutes: 0 },
    { work_date: '2026-11-26', worked_minutes: 0 },
    { work_date: '2026-11-27', worked_minutes: 0 },
    { work_date: '2026-11-28', worked_minutes: 0 },
    { work_date: '2026-11-29', worked_minutes: 0 },
  ];

  test("the total adds the phone's count for today to the server's earlier days", async () => {
    await render(<WeekHoursCard days={WEEK} todayDate="2026-11-25" todayMinutes={90} />);

    // 8h + 7h 30m + 1h 30m
    expect(screen.getByText('17h 0m')).toBeOnTheScreen();
  });

  test("last week's list is not shown, so today's hours never land on the wrong day", async () => {
    await render(<WeekHoursCard days={WEEK} todayDate="2026-11-30" todayMinutes={90} />);

    expect(screen.queryByText('This week')).toBeNull();
  });
});

describe('CodeField', () => {
  test('what is typed is passed on unchanged, and shown in the boxes as capitals', async () => {
    const onChangeText = jest.fn();
    await render(<CodeField label="Invite code" value=" ab" onChangeText={onChangeText} length={8} />);

    await fireEvent.changeText(screen.getByLabelText('Invite code'), ' ab1');

    expect(onChangeText).toHaveBeenCalledWith(' ab1');
    expect(screen.getByText('A', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText('B', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  test('a paste that is too long is cut to the number of boxes', async () => {
    const onChangeText = jest.fn();
    await render(<CodeField label="Invite code" value="" onChangeText={onChangeText} length={8} />);

    await fireEvent.changeText(screen.getByLabelText('Invite code'), ' K7M2AB12XYZ ');

    expect(onChangeText).toHaveBeenCalledWith('K7M2AB12');
  });

  test('an error is shown under the boxes', async () => {
    await render(<CodeField label="Invite code" value="AB" onChangeText={jest.fn()} length={8} error="Enter the code." />);

    expect(screen.getByText('Enter the code.')).toBeOnTheScreen();
    // The boxes are drawn for the eye only; a screen reader reads the input itself.
    expect(screen.getByText('A', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByText('A')).toBeNull();
  });
});
