import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import CreateOrganisationScreen from '@/app/(app)/create-organisation';
import JoinOrganisationScreen from '@/app/(app)/join-organisation';
import { createOrganisation, joinOrganisation } from '@/lib/api';
import { useMembership } from '@/lib/membership-context';

jest.mock('@/lib/api', () => ({
  createOrganisation: jest.fn(),
  joinOrganisation: jest.fn(),
}));
jest.mock('@/lib/membership-context', () => ({
  useMembership: jest.fn(),
}));

const mockCreateOrganisation = jest.mocked(createOrganisation);
const mockJoinOrganisation = jest.mocked(joinOrganisation);
const mockReloadMembership = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockCreateOrganisation.mockResolvedValue(undefined);
  mockJoinOrganisation.mockResolvedValue(undefined);
  mockReloadMembership.mockResolvedValue(undefined);
  jest.mocked(useMembership).mockReturnValue({ membership: null, reloadMembership: mockReloadMembership });
});

describe('the create organisation screen', () => {
  test('a blank name is caught before anything is sent', async () => {
    await render(<CreateOrganisationScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Create organisation' }));

    expect(await screen.findByText('Enter the name of your company or team.')).toBeOnTheScreen();
    expect(mockCreateOrganisation).not.toHaveBeenCalled();
  });

  test("creating sends the name with the phone's timezone, then reloads the membership", async () => {
    await render(<CreateOrganisationScreen />);

    await fireEvent.changeText(screen.getByLabelText('Organisation name'), ' Sunrise Bakery ');
    await fireEvent.press(screen.getByRole('button', { name: 'Create organisation' }));

    await waitFor(() => expect(mockReloadMembership).toHaveBeenCalledTimes(1));
    const phoneTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(mockCreateOrganisation).toHaveBeenCalledWith('Sunrise Bakery', phoneTimezone);
  });

  test('if the refresh fails after creating, trying again does not create a second organisation', async () => {
    mockReloadMembership.mockRejectedValueOnce(new Error("Couldn't refresh your organisation."));
    await render(<CreateOrganisationScreen />);
    await fireEvent.changeText(screen.getByLabelText('Organisation name'), 'Sunrise Bakery');

    await fireEvent.press(screen.getByRole('button', { name: 'Create organisation' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("Couldn't refresh your organisation."));
    await fireEvent.press(screen.getByRole('button', { name: 'Create organisation' }));

    await waitFor(() => expect(mockReloadMembership).toHaveBeenCalledTimes(2));
    expect(mockCreateOrganisation).toHaveBeenCalledTimes(1);
  });
});

describe('the join organisation screen', () => {
  test('a blank code is caught before anything is sent', async () => {
    await render(<JoinOrganisationScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Join organisation' }));

    expect(await screen.findByText('Enter the code your admin gave you.')).toBeOnTheScreen();
    expect(mockJoinOrganisation).not.toHaveBeenCalled();
  });

  test('a wrong code shows the server\'s clear error', async () => {
    mockJoinOrganisation.mockRejectedValue(new Error("That code doesn't match any organisation. Check it and try again."));
    await render(<JoinOrganisationScreen />);

    await fireEvent.changeText(screen.getByLabelText('Invite code'), 'NOPE1234');
    await fireEvent.press(screen.getByRole('button', { name: 'Join organisation' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("That code doesn't match any organisation. Check it and try again."));
    expect(mockReloadMembership).not.toHaveBeenCalled();
  });

  test('the right code joins and reloads the membership, which opens the staff tabs', async () => {
    await render(<JoinOrganisationScreen />);

    await fireEvent.changeText(screen.getByLabelText('Invite code'), ' ab12cd34 ');
    await fireEvent.press(screen.getByRole('button', { name: 'Join organisation' }));

    await waitFor(() => expect(mockReloadMembership).toHaveBeenCalledTimes(1));
    expect(mockJoinOrganisation).toHaveBeenCalledWith('ab12cd34');
  });
});
