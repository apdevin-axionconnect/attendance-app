import { ApiError, NetworkError, onForbidden, request } from './api-client';
import { authClient } from './auth-client';

/** Makes the next fetch call answer with the given status and body text. */
function serverAnswers(status: number, bodyText: string) {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(bodyText === '' ? null : bodyText, { status }));
}

/** Runs the request and returns the error it throws. */
async function errorFrom(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the request to fail, but it succeeded.');
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe('a successful request', () => {
  test('returns the JSON answer', async () => {
    serverAnswers(200, '{"id":"abc","full_name":"Asha Rao"}');

    await expect(request('GET', '/api/me')).resolves.toEqual({ id: 'abc', full_name: 'Asha Rao' });
  });

  test('goes to the server address with the session cookie attached', async () => {
    serverAnswers(200, '[]');

    await request('POST', '/api/sites', { name: 'Main shop' });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      'http://api.test/api/sites',
      expect.objectContaining({
        method: 'POST',
        body: '{"name":"Main shop"}',
        credentials: 'omit',
        headers: expect.objectContaining({ Cookie: 'session=test' }),
      }),
    );
  });

  test('an empty answer gives undefined instead of a parsing error', async () => {
    serverAnswers(204, '');

    await expect(request('DELETE', '/api/face')).resolves.toBeUndefined();
  });

  test('"null" is a real answer, as when the user has no organisation', async () => {
    serverAnswers(200, 'null');

    await expect(request('GET', '/api/membership')).resolves.toBeNull();
  });
});

describe('when the server cannot be reached', () => {
  test('no connection gives a NetworkError with a message for the user', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));

    const error = await errorFrom(() => request('GET', '/api/me'));

    expect(error).toBeInstanceOf(NetworkError);
    expect((error as Error).message).toContain("Can't reach the server");
  });

  test.each([502, 503, 504])('a %i from the hosting proxy counts as unreachable', async (status) => {
    serverAnswers(status, '<html><body>Bad Gateway</body></html>');

    expect(await errorFrom(() => request('GET', '/api/me'))).toBeInstanceOf(NetworkError);
  });

  test('an answer that is not JSON is never shown to the user as gibberish', async () => {
    serverAnswers(200, '<html><body>Welcome to nginx</body></html>');

    const error = await errorFrom(() => request('GET', '/api/me'));

    expect(error).toBeInstanceOf(NetworkError);
    expect((error as Error).message).not.toContain('JSON');
  });
});

describe('when the server says no', () => {
  test("the server's own message is passed on, with the status", async () => {
    serverAnswers(404, '{"message":"That code doesn\'t match any organisation."}');

    const error = await errorFrom(() => request('POST', '/api/organisations/join', { code: 'X' }));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: "That code doesn't match any organisation." });
  });

  test('an expired session signs the user out', async () => {
    serverAnswers(401, '{"message":"Please sign in again."}');

    const error = await errorFrom(() => request('GET', '/api/me'));

    expect(authClient.signOut).toHaveBeenCalledTimes(1);
    expect(error).toMatchObject({ status: 401 });
  });

  test('a 403 tells listeners, so the app can reload a role that changed', async () => {
    serverAnswers(403, '{"message":"Only admins and managers can do this."}');
    const listener = jest.fn();
    const stopListening = onForbidden(listener);

    await errorFrom(() => request('GET', '/api/board'));
    stopListening();
    await errorFrom(() => request('GET', '/api/board'));

    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('other errors do not sign the user out or signal a role change', async () => {
    serverAnswers(500, '{"message":"Something went wrong. Please try again."}');
    const listener = jest.fn();
    const stopListening = onForbidden(listener);

    await errorFrom(() => request('GET', '/api/me'));
    stopListening();

    expect(authClient.signOut).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('ApiError.isSignedOut', () => {
  test('is true only for an expired or missing session', () => {
    expect(new ApiError(401, 'sign in').isSignedOut).toBe(true);
    expect(new ApiError(403, 'no').isSignedOut).toBe(false);
  });
});

describe('ApiError.isPermanent', () => {
  test.each([400, 403, 404, 409, 413, 422])('%i will never succeed if sent again', (status) => {
    expect(new ApiError(status, 'no').isPermanent).toBe(true);
  });

  test.each([401, 408, 429, 500, 503])('%i may succeed later', (status) => {
    expect(new ApiError(status, 'later').isPermanent).toBe(false);
  });
});
