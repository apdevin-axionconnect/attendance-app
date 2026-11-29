import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Button } from '@/components/ui/button';

import { fetchMyMembership, type Membership, onForbidden } from './api';
import { MembershipProvider, useMembership } from './membership-context';

jest.mock('./api', () => ({
  fetchMyMembership: jest.fn(),
  onForbidden: jest.fn(() => () => {}),
}));

const { clearCachedAnswersForTests } = jest.requireMock('./local-cache');
const mockFetchMyMembership = jest.mocked(fetchMyMembership);
const mockOnForbidden = jest.mocked(onForbidden);

const STAFF_AT_BAKERY: Membership = {
  id: 'membership-1',
  org_id: 'org-1',
  org_name: 'Sunrise Bakery',
  role: 'staff',
  invite_code: null,
};

/** Shows what the screens below the provider would see. */
function WhatScreensSee() {
  const { membership } = useMembership();
  return <Text>{membership ? `${membership.role} at ${membership.org_name}` : 'no organisation'}</Text>;
}

function renderProvider(userId = 'user-1') {
  return render(
    <MembershipProvider
      userId={userId}
      loadingView={<Text>loading…</Text>}
      renderError={(message, retry) => (
        <>
          <Text>error screen: {message}</Text>
          <Button label="Try again" onPress={retry} />
        </>
      )}>
      <WhatScreensSee />
    </MembershipProvider>,
  );
}

function serverIsDown() {
  mockFetchMyMembership.mockRejectedValue(new Error("Can't reach the server."));
}

beforeEach(() => {
  clearCachedAnswersForTests();
  jest.clearAllMocks();
  mockOnForbidden.mockReturnValue(() => {});
});

describe('MembershipProvider', () => {
  test('shows the loading view, then gives screens the membership', async () => {
    mockFetchMyMembership.mockResolvedValue(STAFF_AT_BAKERY);
    await renderProvider();

    await waitFor(() => expect(screen.getByText('staff at Sunrise Bakery')).toBeOnTheScreen());
  });

  test('a user with no organisation is a normal answer, not an error', async () => {
    mockFetchMyMembership.mockResolvedValue(null);
    await renderProvider();

    await waitFor(() => expect(screen.getByText('no organisation')).toBeOnTheScreen());
  });

  test('opened with no connection, it uses the membership saved on the phone', async () => {
    mockFetchMyMembership.mockResolvedValue(STAFF_AT_BAKERY);
    const online = await renderProvider();
    await waitFor(() => expect(screen.getByText('staff at Sunrise Bakery')).toBeOnTheScreen());
    await online.unmount();

    serverIsDown();
    await renderProvider();

    await waitFor(() => expect(screen.getByText('staff at Sunrise Bakery')).toBeOnTheScreen());
    expect(screen.queryByText('error screen', { exact: false })).toBeNull();
  });

  test('with no connection and nothing saved, the error screen offers a retry that works', async () => {
    serverIsDown();
    await renderProvider();
    await waitFor(() => expect(screen.getByText("error screen: Can't reach the server.")).toBeOnTheScreen());

    mockFetchMyMembership.mockResolvedValue(STAFF_AT_BAKERY);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.getByText('staff at Sunrise Bakery')).toBeOnTheScreen());
  });

  test("the saved membership belongs to one user and is not shown to another on the same phone", async () => {
    mockFetchMyMembership.mockResolvedValue(STAFF_AT_BAKERY);
    const firstUser = await renderProvider('user-1');
    await waitFor(() => expect(screen.getByText('staff at Sunrise Bakery')).toBeOnTheScreen());
    await firstUser.unmount();

    serverIsDown();
    await renderProvider('user-2');

    await waitFor(() => expect(screen.getByText('error screen', { exact: false })).toBeOnTheScreen());
  });

  test('when the server refuses a request (403), the membership is reloaded and screens follow', async () => {
    mockFetchMyMembership.mockResolvedValue(STAFF_AT_BAKERY);
    await renderProvider();
    await waitFor(() => expect(screen.getByText('staff at Sunrise Bakery')).toBeOnTheScreen());
    const tellProviderAccessWasRefused = mockOnForbidden.mock.calls[0][0];

    // An admin has removed this person from the organisation.
    mockFetchMyMembership.mockResolvedValue(null);
    await act(async () => {
      tellProviderAccessWasRefused();
    });

    await waitFor(() => expect(screen.getByText('no organisation')).toBeOnTheScreen());
  });
});
