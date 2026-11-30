const mockStored = new Map<string, string>();
const mockGetItem = jest.fn(async (key: string) => mockStored.get(key) ?? null);
const mockSetItem = jest.fn(async (key: string, value: string) => {
  mockStored.set(key, value);
});
let mockNextId = 1;

jest.mock('expo-secure-store', () => ({ getItemAsync: mockGetItem, setItemAsync: mockSetItem }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `made-up-id-${mockNextId++}` }));

/** Loads a fresh copy of the module, as happens each time the app starts. */
function freshGetDeviceId(): () => Promise<string | null> {
  let getDeviceId: () => Promise<string | null> = async () => null;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- a fresh copy per test needs require
    getDeviceId = require('./device-id').getDeviceId;
  });
  return getDeviceId;
}

beforeEach(() => {
  mockStored.clear();
  mockNextId = 1;
  jest.clearAllMocks();
  mockGetItem.mockImplementation(async (key: string) => mockStored.get(key) ?? null);
});

describe('the id of this installed copy of the app', () => {
  test('it is made up once, saved, and the same every time it is asked for', async () => {
    const getDeviceId = freshGetDeviceId();

    const first = await getDeviceId();
    const second = await getDeviceId();

    expect(first).toBe('made-up-id-1');
    expect(second).toBe('made-up-id-1');
    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  test('after the app restarts, the saved id is used and no new one is made', async () => {
    await freshGetDeviceId()();
    const afterRestart = await freshGetDeviceId()();

    expect(afterRestart).toBe('made-up-id-1');
    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  test('if secure storage cannot be used, there is no id and nothing is thrown', async () => {
    mockGetItem.mockRejectedValue(new Error('storage unavailable'));

    expect(await freshGetDeviceId()()).toBeNull();
  });
});
