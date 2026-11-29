import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Button } from '@/components/ui/button';

import { readCachedAnswer } from './local-cache';
import { useAsyncData } from './use-async-data';

/** The in-memory stand-in for the phone's cache (see jest.setup.ts) exposes this extra helper. */
const { clearCachedAnswersForTests } = jest.requireMock('./local-cache');

type ProbeProps = {
  load: () => Promise<string>;
  cacheKey?: string;
};

/** A tiny screen that shows what the hook reports, so tests can read it, with a button to reload. */
function Probe({ load, cacheKey }: ProbeProps) {
  const { data, error, isLoading, isFromCache, reload } = useAsyncData(load, { cacheKey });
  return (
    <>
      <Text>data: {data ?? 'none'}</Text>
      <Text>error: {error ?? 'none'}</Text>
      <Text>loading: {String(isLoading)}</Text>
      <Text>from cache: {String(isFromCache)}</Text>
      <Button label="Reload" onPress={reload} />
    </>
  );
}

beforeEach(() => {
  clearCachedAnswersForTests();
});

describe('useAsyncData', () => {
  test('starts loading, then shows the data', async () => {
    const load = jest.fn(async () => 'November report');
    await render(<Probe load={load} />);

    await waitFor(() => expect(screen.getByText('data: November report')).toBeOnTheScreen());

    expect(screen.getByText('loading: false')).toBeOnTheScreen();
    expect(screen.getByText('error: none')).toBeOnTheScreen();
  });

  test('a failed load shows the error and no data', async () => {
    const load = jest.fn(async () => {
      throw new Error("Can't reach the server.");
    });
    await render(<Probe load={load} />);

    await waitFor(() => expect(screen.getByText("error: Can't reach the server.")).toBeOnTheScreen());

    expect(screen.getByText('data: none')).toBeOnTheScreen();
  });

  test('when the question changes, the old answer is not shown under the new one', async () => {
    const loadNovember = jest.fn(async () => 'November report');
    // The second question never answers, as on a slow connection.
    const loadOctober = jest.fn(() => new Promise<string>(() => {}));
    const rendered = await render(<Probe load={loadNovember} />);
    await waitFor(() => expect(screen.getByText('data: November report')).toBeOnTheScreen());

    await rendered.rerender(<Probe load={loadOctober} />);

    expect(screen.getByText('data: none')).toBeOnTheScreen();
    expect(screen.getByText('loading: true')).toBeOnTheScreen();
  });

  test('reload replaces an earlier error once the server answers again', async () => {
    let isServerDown = true;
    const load = jest.fn(async () => {
      if (isServerDown) throw new Error("Can't reach the server.");
      return 'November report';
    });
    await render(<Probe load={load} />);
    await waitFor(() => expect(screen.getByText("error: Can't reach the server.")).toBeOnTheScreen());

    isServerDown = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Reload' }));

    await waitFor(() => expect(screen.getByText('data: November report')).toBeOnTheScreen());
    expect(screen.getByText('error: none')).toBeOnTheScreen();
  });

  test('a failed reload keeps what was already on screen', async () => {
    let isServerDown = false;
    const load = jest.fn(async () => {
      if (isServerDown) throw new Error("Can't reach the server.");
      return 'November report';
    });
    await render(<Probe load={load} />);
    await waitFor(() => expect(screen.getByText('data: November report')).toBeOnTheScreen());

    isServerDown = true;
    await fireEvent.press(screen.getByRole('button', { name: 'Reload' }));

    await waitFor(() => expect(screen.getByText("error: Can't reach the server.")).toBeOnTheScreen());
    expect(screen.getByText('data: November report')).toBeOnTheScreen();
  });
});

describe('useAsyncData with a cache key', () => {
  test('a successful answer is saved on the phone', async () => {
    await render(<Probe load={async () => 'Main shop'} cacheKey="my-sites:user-1" />);
    await waitFor(() => expect(screen.getByText('data: Main shop')).toBeOnTheScreen());

    expect(await readCachedAnswer('my-sites:user-1')).toBe('Main shop');
  });

  test('with no connection, the saved answer is shown instead of an error screen', async () => {
    const online = await render(<Probe load={async () => 'Main shop'} cacheKey="my-sites:user-1" />);
    await waitFor(() => expect(screen.getByText('data: Main shop')).toBeOnTheScreen());
    await online.unmount();

    // The app is opened again, this time offline.
    const loadOffline = async () => {
      throw new Error("Can't reach the server.");
    };
    await render(<Probe load={loadOffline} cacheKey="my-sites:user-1" />);

    await waitFor(() => expect(screen.getByText('data: Main shop')).toBeOnTheScreen());
    expect(screen.getByText('from cache: true')).toBeOnTheScreen();
  });

  test('one user never sees what was saved for another', async () => {
    const first = await render(<Probe load={async () => 'Main shop'} cacheKey="my-sites:user-1" />);
    await waitFor(() => expect(screen.getByText('data: Main shop')).toBeOnTheScreen());
    await first.unmount();

    const loadOffline = async () => {
      throw new Error("Can't reach the server.");
    };
    await render(<Probe load={loadOffline} cacheKey="my-sites:user-2" />);

    await waitFor(() => expect(screen.getByText("error: Can't reach the server.")).toBeOnTheScreen());
    expect(screen.getByText('data: none')).toBeOnTheScreen();
  });
});
