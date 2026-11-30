import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import ContractorDetailScreen from '@/app/(app)/contractor/[contractorId]';
import ContractorsScreen from '@/app/(app)/contractors';
import {
  type Contractor,
  type ContractorDetail,
  createContractor,
  deleteContractor,
  fetchContractorDetail,
  fetchContractors,
  setContractorMember,
} from '@/lib/api';

jest.mock('@/lib/api', () => ({
  createContractor: jest.fn(),
  deleteContractor: jest.fn(),
  fetchContractorDetail: jest.fn(),
  fetchContractors: jest.fn(),
  setContractorMember: jest.fn(),
}));

const BUILDRIGHT: Contractor = { id: 'c1', name: 'BuildRight', headcount_limit: 10, headcount: 3 };
const NO_LIMIT: Contractor = { id: 'c2', name: 'QuickHands', headcount_limit: null, headcount: 1 };

const DETAIL = {
  id: 'c1',
  name: 'BuildRight',
  headcount_limit: 1,
  members: [
    { membership_id: 'm1', full_name: 'Sam Staff', role: 'staff', is_assigned: true },
    { membership_id: 'm2', full_name: 'Tara Temp', role: 'staff', is_assigned: false },
  ],
} as ContractorDetail;

async function untilLoaded() {
  await waitFor(() => expect(screen.queryByLabelText('Loading')).toBeNull());
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({ contractorId: 'c1' });
  jest.mocked(fetchContractors).mockResolvedValue([BUILDRIGHT, NO_LIMIT]);
  jest.mocked(fetchContractorDetail).mockResolvedValue(DETAIL);
  jest.mocked(createContractor).mockResolvedValue(BUILDRIGHT);
  jest.mocked(setContractorMember).mockResolvedValue(undefined);
  jest.mocked(deleteContractor).mockResolvedValue(undefined);
});

describe('the list of contractors', () => {
  test('each contractor shows its headcount, against its limit if it has one', async () => {
    await render(<ContractorsScreen />);
    await untilLoaded();

    expect(screen.getByText('3 of 10 people')).toBeOnTheScreen();
    expect(screen.getByText('1 person')).toBeOnTheScreen();
  });

  test('a contractor needs a name, and the limit must be a whole number if given', async () => {
    await render(<ContractorsScreen />);
    await untilLoaded();

    await fireEvent.changeText(screen.getByLabelText('Most people allowed (optional)'), 'ten');
    await fireEvent.press(screen.getByRole('button', { name: 'Add contractor' }));

    expect(screen.getByText("Enter the contractor's name.")).toBeOnTheScreen();
    expect(screen.getByText('Enter a whole number from 1 to 100000.')).toBeOnTheScreen();
    expect(createContractor).not.toHaveBeenCalled();
  });

  test('the limit is optional: left empty, the contractor is added with none', async () => {
    await render(<ContractorsScreen />);
    await untilLoaded();

    await fireEvent.changeText(screen.getByLabelText('Name'), ' QuickHands ');
    await fireEvent.press(screen.getByRole('button', { name: 'Add contractor' }));
    await waitFor(() => expect(createContractor).toHaveBeenCalledWith('QuickHands', null));
  });

  test('a limit that is given is sent as a number', async () => {
    await render(<ContractorsScreen />);
    await untilLoaded();

    await fireEvent.changeText(screen.getByLabelText('Name'), 'BuildRight');
    await fireEvent.changeText(screen.getByLabelText('Most people allowed (optional)'), '25');
    await fireEvent.press(screen.getByRole('button', { name: 'Add contractor' }));

    await waitFor(() => expect(createContractor).toHaveBeenCalledWith('BuildRight', 25));
  });
});

describe('one contractor', () => {
  test('the heading counts the people switched on against the limit', async () => {
    await render(<ContractorDetailScreen />);
    await untilLoaded();

    expect(screen.getByText('1 of 1 person')).toBeOnTheScreen();
  });

  test("when the server refuses because the limit is reached, its reason is shown", async () => {
    jest.mocked(setContractorMember).mockRejectedValue(new Error('This contractor is at its headcount limit.'));
    await render(<ContractorDetailScreen />);
    await untilLoaded();

    await fireEvent(screen.getByLabelText('Tara Temp comes from BuildRight'), 'valueChange', true);

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('This contractor is at its headcount limit.'));
    expect(setContractorMember).toHaveBeenCalledWith('c1', 'm2', true);
  });

  test('removing the contractor asks first; Keep changes nothing, confirming removes it and goes back', async () => {
    await render(<ContractorDetailScreen />);
    await untilLoaded();

    await fireEvent.press(screen.getByRole('button', { name: 'Remove this contractor' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Keep' }));
    expect(deleteContractor).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Remove this contractor' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove contractor' }));
    await waitFor(() => expect(deleteContractor).toHaveBeenCalledWith('c1'));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});
