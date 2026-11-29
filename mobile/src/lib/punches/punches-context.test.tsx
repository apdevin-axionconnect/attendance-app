import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Button } from '@/components/ui/button';

import type { PunchRepository } from './punch-repository';
import { PunchesProvider, usePunches } from './punches-context';
import { punchDraft } from './test-helpers';
import type { PunchView } from './types';

const CLOCKED_IN: PunchView = {
  clientEventId: 'event-1',
  type: 'in',
  time: '2026-01-05T09:00:00.000Z',
  status: 'accepted',
  flagReason: null,
  syncError: null,
};

const WAITING_BREAK: PunchView = { ...CLOCKED_IN, clientEventId: 'event-2', type: 'break_start', status: 'pending' };

/** A stand-in repository whose every answer the test controls. */
function fakeRepository(overrides: Partial<PunchRepository> = {}): jest.Mocked<PunchRepository> {
  return {
    record: jest.fn(async () => {}),
    listTodayFromPhone: jest.fn(async () => []),
    listToday: jest.fn(async () => []),
    countPending: jest.fn(async () => 0),
    sync: jest.fn(async () => {}),
    ...overrides,
  } as jest.Mocked<PunchRepository>;
}

/** Shows what a screen would see, with buttons for the actions a screen can take. */
function WhatScreensSee() {
  const { today, isLoaded, pendingCount, isSyncing, recordPunch, syncNow } = usePunches();
  return (
    <>
      <Text>loaded: {String(isLoaded)}</Text>
      <Text>punches: {today.map((punch) => `${punch.type}/${punch.status}`).join(', ') || 'none'}</Text>
      <Text>pending: {pendingCount}</Text>
      <Text>syncing: {String(isSyncing)}</Text>
      <Button label="Start break" onPress={() => recordPunch(punchDraft({ clientEventId: 'event-2', type: 'break_start' }))} />
      <Button label="Sync now" onPress={syncNow} />
    </>
  );
}

function renderProvider(repository: PunchRepository) {
  return render(
    <PunchesProvider userId="user-1" repository={repository}>
      <WhatScreensSee />
    </PunchesProvider>,
  );
}

describe('PunchesProvider at start-up', () => {
  test("nothing is known at first, so screens are told the list is not loaded", async () => {
    const neverAnswers = () => new Promise<PunchView[]>(() => {});
    await renderProvider(fakeRepository({ listTodayFromPhone: jest.fn(neverAnswers) }));

    expect(screen.getByText('loaded: false')).toBeOnTheScreen();
  });

  test("the phone's own copy is shown first, without waiting for the server", async () => {
    const serverNeverAnswers = () => new Promise<void>(() => {});
    const repository = fakeRepository({
      listTodayFromPhone: jest.fn(async () => [CLOCKED_IN]),
      sync: jest.fn(serverNeverAnswers),
    });
    await renderProvider(repository);

    await waitFor(() => expect(screen.getByText('punches: in/accepted')).toBeOnTheScreen());

    expect(screen.getByText('loaded: true')).toBeOnTheScreen();
    expect(repository.listToday).not.toHaveBeenCalled();
  });

  test('then queued punches are synced and the list is refreshed from the server', async () => {
    const repository = fakeRepository({ listToday: jest.fn(async () => [CLOCKED_IN]) });
    await renderProvider(repository);

    await waitFor(() => expect(repository.listToday).toHaveBeenCalled());

    expect(repository.sync).toHaveBeenCalledWith({ force: false });
    expect(screen.getByText('punches: in/accepted')).toBeOnTheScreen();
  });
});

describe('recording a punch', () => {
  test('it is saved on the phone and shown as waiting straight away', async () => {
    const repository = fakeRepository({ listTodayFromPhone: jest.fn(async () => [CLOCKED_IN]) });
    await renderProvider(repository);
    await waitFor(() => expect(screen.getByText('loaded: true')).toBeOnTheScreen());

    // From now on the phone holds one more punch, and the server is unreachable.
    repository.listTodayFromPhone.mockResolvedValue([CLOCKED_IN, WAITING_BREAK]);
    repository.countPending.mockResolvedValue(1);
    repository.sync.mockImplementation(() => new Promise<void>(() => {}));
    await fireEvent.press(screen.getByRole('button', { name: 'Start break' }));

    await waitFor(() => expect(screen.getByText('punches: in/accepted, break_start/pending')).toBeOnTheScreen());
    expect(repository.record).toHaveBeenCalledWith(expect.objectContaining({ clientEventId: 'event-2' }));
    expect(screen.getByText('pending: 1')).toBeOnTheScreen();
  });
});

describe('Sync now', () => {
  test('forces a sync, skipping the retry delay', async () => {
    const repository = fakeRepository();
    await renderProvider(repository);
    await waitFor(() => expect(screen.getByText('loaded: true')).toBeOnTheScreen());

    await fireEvent.press(screen.getByRole('button', { name: 'Sync now' }));

    await waitFor(() => expect(repository.sync).toHaveBeenCalledWith({ force: true }));
  });

  test('if the sync fails unexpectedly, the button does not stay spinning', async () => {
    const repository = fakeRepository();
    await renderProvider(repository);
    await waitFor(() => expect(screen.getByText('loaded: true')).toBeOnTheScreen());

    repository.sync.mockRejectedValue(new Error('unexpected'));
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Sync now' }));
    });

    await waitFor(() => expect(screen.getByText('syncing: false')).toBeOnTheScreen());
  });
});
