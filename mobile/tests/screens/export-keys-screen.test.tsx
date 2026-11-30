import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ExportKeysScreen from '@/app/(app)/export-keys';
import { createExportKey, type ExportKey, fetchExportKeys, revokeExportKey } from '@/lib/api';

jest.mock('@/lib/api', () => ({
  createExportKey: jest.fn(),
  fetchExportKeys: jest.fn(),
  revokeExportKey: jest.fn(),
}));

const PAYROLL: ExportKey = {
  id: 'key-1',
  name: 'Payroll',
  key_ending: '9f3a',
  created_at: '2026-01-05T09:00:00Z',
  last_used_at: null,
};

async function untilLoaded() {
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchExportKeys).mockResolvedValue([PAYROLL]);
  jest.mocked(createExportKey).mockResolvedValue({ ...PAYROLL, id: 'key-2', name: 'HR', key: 'att_secret1234' });
  jest.mocked(revokeExportKey).mockResolvedValue(undefined);
});

describe('export keys', () => {
  test('a key needs a name before it is created', async () => {
    await render(<ExportKeysScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Create key' }));

    expect(screen.getByText('Give the key a name', { exact: false })).toBeOnTheScreen();
    expect(createExportKey).not.toHaveBeenCalled();
  });

  test('a new key is shown once, and is gone after "I have saved it"', async () => {
    await render(<ExportKeysScreen />);
    await untilLoaded();

    await fireEvent.changeText(screen.getByLabelText('Name'), ' HR ');
    await fireEvent.press(screen.getByRole('button', { name: 'Create key' }));

    expect(await screen.findByText('att_secret1234')).toBeOnTheScreen();
    expect(createExportKey).toHaveBeenCalledWith('HR');

    await fireEvent.press(screen.getByRole('button', { name: 'I have saved it' }));
    expect(screen.queryByText('att_secret1234')).toBeNull();
  });

  test('existing keys show only their name, ending and use, never the key', async () => {
    await render(<ExportKeysScreen />);
    await untilLoaded();

    expect(screen.getByText('Payroll')).toBeOnTheScreen();
    expect(screen.getByText('Ends in 9f3a', { exact: false })).toBeOnTheScreen();
    expect(screen.getByText('never used', { exact: false })).toBeOnTheScreen();
  });

  test('switching a key off asks first; Keep changes nothing, Switch off revokes it', async () => {
    await render(<ExportKeysScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Switch off Payroll' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep' }));
    expect(revokeExportKey).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Switch off Payroll' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(revokeExportKey).toHaveBeenCalledWith('key-1'));
  });
});
