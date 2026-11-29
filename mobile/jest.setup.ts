/**
 * Runs before every test file.
 *
 * Tests run on a computer, not a phone, so anything that needs the phone
 * itself or the network is replaced here with a simple stand-in. Individual
 * tests then say what those stand-ins should answer.
 */

// The app refuses to start without the API address (see src/lib/env.ts).
process.env.EXPO_PUBLIC_API_URL = 'http://api.test';

// Vibration needs a phone.
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));

// Signing in and reading the session need a server. Tests that care about
// the session set these functions' answers themselves.
jest.mock('@/lib/auth-client', () => ({
  authClient: {
    getCookie: jest.fn(async () => 'session=test'),
    signOut: jest.fn(async () => undefined),
    useSession: jest.fn(() => ({ data: null, isPending: false })),
    signIn: { email: jest.fn(async () => ({ error: null })) },
    signUp: { email: jest.fn(async () => ({ error: null })) },
  },
  describeAuthError: (error: { status?: number; message?: string }) =>
    error.status ? (error.message ?? 'Something went wrong. Please try again.') : "Can't reach the server.",
}));

// Navigation. Screens under test are drawn on their own, without the real
// router, so moving between screens is recorded instead of performed.
jest.mock('expo-router', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
    Link: ({ children }: { children: unknown }) => React.createElement(Text, { accessibilityRole: 'link' }, children),
    // On a real phone this runs when a screen comes into view. In a test the
    // screen is in view from the start, so it runs once when drawn.
    useFocusEffect: (effect: () => void) => React.useEffect(effect, [effect]),
    useLocalSearchParams: jest.fn(() => ({})),
  };
});

// The phone's network status. Tests fire the listener themselves when they
// want to pretend the connection came back.
jest.mock('expo-network', () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

// The phone's SQLite cache of server answers, replaced by a plain in-memory
// map. Tests can read and fill it through the two exported functions.
jest.mock('@/lib/local-cache', () => {
  const savedAnswers = new Map<string, unknown>();
  return {
    writeCachedAnswer: jest.fn(async (key: string, answer: unknown) => {
      savedAnswers.set(key, answer);
    }),
    readCachedAnswer: jest.fn(async (key: string) => savedAnswers.get(key)),
    clearCachedAnswersForTests: () => savedAnswers.clear(),
  };
});

// How long a test waits for something to appear on screen. The default of
// one second is too short for the first test of a file when many files are
// starting at once on a slow machine, which made tests fail now and then.
const { configure } = jest.requireActual('@testing-library/react-native');
configure({ asyncUtilTimeout: 10_000 });
