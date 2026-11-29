import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';

import CaptureScreen from '@/app/(app)/capture';
import { tapError, tapSuccess } from '@/lib/haptics';
import { usePunches } from '@/lib/punches/punches-context';
import { saveCompressedSelfie } from '@/lib/punches/selfie-files';
import type { PunchView } from '@/lib/punches/types';
import { useLiveLocation } from '@/lib/use-live-location';

// A stand-in camera: it draws nothing and "takes" a fixed photo.
jest.mock('expo-camera', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const CameraView = React.forwardRef((_props: object, ref: unknown) => {
    React.useImperativeHandle(ref, () => ({
      takePictureAsync: async () => ({ uri: 'file:///camera/photo.jpg' }),
    }));
    return React.createElement(View, { testID: 'camera' });
  });
  CameraView.displayName = 'CameraView';
  return { CameraView, useCameraPermissions: jest.fn() };
});
jest.mock('expo-crypto', () => ({ randomUUID: () => 'new-event-id' }));
jest.mock('@/lib/punches/punches-context', () => ({ usePunches: jest.fn() }));
jest.mock('@/lib/punches/selfie-files', () => ({ saveCompressedSelfie: jest.fn() }));
jest.mock('@/lib/use-live-location', () => ({ useLiveLocation: jest.fn() }));
jest.mock('@/lib/haptics', () => ({ tapSuccess: jest.fn(), tapError: jest.fn() }));

const CLOCK_IN: PunchView = {
  clientEventId: 'event-1',
  type: 'in',
  time: '2026-01-05T03:30:00Z',
  status: 'accepted',
  flagReason: null,
  syncError: null,
};

const mockRecordPunch = jest.fn();

type Situation = {
  /** What the address that opened the screen asks for. */
  params: { type?: string; siteId?: string };
  today?: PunchView[];
  isCameraAllowed?: boolean;
};

async function renderCapture(situation: Situation) {
  jest.mocked(useLocalSearchParams).mockReturnValue(situation.params);
  jest.mocked(useCameraPermissions).mockReturnValue([
    { granted: situation.isCameraAllowed ?? true, canAskAgain: true },
    jest.fn(),
    jest.fn(),
  ] as never);
  jest.mocked(useLiveLocation).mockReturnValue({
    location: { status: 'ready', latitude: 12.9716, longitude: 77.5946, accuracyM: 8, isMocked: false },
    retry: jest.fn(),
  });
  jest.mocked(usePunches).mockReturnValue({
    today: situation.today ?? [],
    isLoaded: true,
    pendingCount: 0,
    isSyncing: false,
    recordPunch: mockRecordPunch,
    syncNow: jest.fn(),
    refresh: jest.fn(),
  });
  await render(<CaptureScreen />);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRecordPunch.mockResolvedValue(undefined);
  jest.mocked(saveCompressedSelfie).mockResolvedValue('new-event-id.jpg');
});

describe('what the screen will and will not do', () => {
  test('a clock-in for someone who is clocked out shows the camera', async () => {
    await renderCapture({ params: { type: 'in', siteId: 'shop' } });

    expect(screen.getByText('Clock in')).toBeOnTheScreen();
    expect(screen.getByTestId('camera')).toBeOnTheScreen();
  });

  test('a link asking for something that is not a clock-in or clock-out is refused', async () => {
    await renderCapture({ params: { type: 'break_start', siteId: 'shop' } });

    expect(screen.getByText('Nothing to do here')).toBeOnTheScreen();
    expect(screen.queryByTestId('camera')).toBeNull();
  });

  test('a link asking to clock out when the person is not clocked in is refused', async () => {
    await renderCapture({ params: { type: 'out', siteId: 'shop' } });

    expect(screen.getByText('Nothing to do here')).toBeOnTheScreen();
  });

  test('a link asking to clock in a second time is refused', async () => {
    await renderCapture({ params: { type: 'in', siteId: 'shop' }, today: [CLOCK_IN] });

    expect(screen.getByText('Nothing to do here')).toBeOnTheScreen();
  });

  test('a link with no site is refused', async () => {
    await renderCapture({ params: { type: 'in' } });

    expect(screen.getByText('Nothing to do here')).toBeOnTheScreen();
  });

  test('without camera permission it explains why the camera is needed', async () => {
    await renderCapture({ params: { type: 'in', siteId: 'shop' }, isCameraAllowed: false });

    expect(screen.getByText('Camera access is off')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Allow camera' })).toBeOnTheScreen();
    expect(screen.queryByTestId('camera')).toBeNull();
  });
});

describe('taking the selfie', () => {
  test('the photo is compressed, the punch recorded with it, and Done closes the success screen', async () => {
    await renderCapture({ params: { type: 'in', siteId: 'shop' } });

    await fireEvent.press(screen.getByRole('button', { name: 'Take selfie and clock in' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Done' }));

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(tapSuccess).toHaveBeenCalledTimes(1);
    expect(saveCompressedSelfie).toHaveBeenCalledWith('file:///camera/photo.jpg', 'new-event-id');
    expect(mockRecordPunch).toHaveBeenCalledWith(
      expect.objectContaining({
        clientEventId: 'new-event-id',
        siteId: 'shop',
        type: 'in',
        latitude: 12.9716,
        selfieFileName: 'new-event-id.jpg',
      }),
    );
  });

  test('a double tap on the shutter makes one punch, not two', async () => {
    await renderCapture({ params: { type: 'in', siteId: 'shop' } });
    const shutter = screen.getByRole('button', { name: 'Take selfie and clock in' });

    await fireEvent.press(shutter);
    await fireEvent.press(shutter);

    expect(await screen.findByRole('button', { name: 'Done' })).toBeOnTheScreen();
    expect(mockRecordPunch).toHaveBeenCalledTimes(1);
  });

  test('the success screen only claims what is known: a punch not yet sent is saved, not accepted', async () => {
    await renderCapture({ params: { type: 'in', siteId: 'shop' } });

    await fireEvent.press(screen.getByRole('button', { name: 'Take selfie and clock in' }));

    expect(await screen.findByText('Saved on this phone', { exact: false })).toBeOnTheScreen();
    expect(screen.queryByText('Accepted.')).toBeNull();
  });

  test('if the photo cannot be saved, the person can try again and nothing is recorded', async () => {
    jest.mocked(saveCompressedSelfie).mockRejectedValueOnce(new Error('disk full'));
    await renderCapture({ params: { type: 'in', siteId: 'shop' } });

    await fireEvent.press(screen.getByRole('button', { name: 'Take selfie and clock in' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not take the photo. Please try again.'));
    expect(mockRecordPunch).not.toHaveBeenCalled();
    expect(tapError).toHaveBeenCalledTimes(1);
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Take selfie and clock in' })).toBeEnabled();
  });
});
