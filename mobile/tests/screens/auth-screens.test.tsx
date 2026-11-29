import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import SignInScreen from '@/app/(auth)/sign-in';
import SignUpScreen from '@/app/(auth)/sign-up';
import { authClient } from '@/lib/auth-client';

const mockSignIn = jest.mocked(authClient.signIn.email);
const mockSignUp = jest.mocked(authClient.signUp.email);

/** The shape the auth library uses for "it worked" and "it failed". */
const SUCCESS = { data: {}, error: null } as never;
function failure(error: { status?: number; message?: string }) {
  return { data: null, error } as never;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSignIn.mockResolvedValue(SUCCESS);
  mockSignUp.mockResolvedValue(SUCCESS);
});

describe('the sign-in screen', () => {
  test('an empty form shows what is missing and does not contact the server', async () => {
    await render(<SignInScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter your email address.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your password.')).toBeOnTheScreen();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  test('a badly written email is caught before anything is sent', async () => {
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'asha@company');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password123');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter a valid email address', { exact: false })).toBeOnTheScreen();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  test('a valid form signs in, with spaces around the email removed', async () => {
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByLabelText('Email'), '  asha@company.com ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password123');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith({ email: 'asha@company.com', password: 'password123' }),
    );
  });

  test('a wrong password shows the server\'s message', async () => {
    mockSignIn.mockResolvedValue(failure({ status: 401, message: 'Invalid email or password' }));
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'asha@company.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong-password');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password'));
  });

  test('with no connection it says the server cannot be reached', async () => {
    mockSignIn.mockResolvedValue(failure({ message: 'Network request failed' }));
    await render(<SignInScreen />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'asha@company.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password123');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("Can't reach the server."));
  });
});

describe('the sign-up screen', () => {
  test('an empty form shows an error under every field', async () => {
    await render(<SignUpScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter your full name.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your email address.')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  test('a valid form creates the account and sends the name, which becomes the profile name', async () => {
    await render(<SignUpScreen />);

    await fireEvent.changeText(screen.getByLabelText('Full name'), ' Asha Rao ');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'asha@company.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password123');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() =>
      expect(mockSignUp).toHaveBeenCalledWith({ name: 'Asha Rao', email: 'asha@company.com', password: 'password123' }),
    );
  });

  test('an email that is already registered shows the server\'s message', async () => {
    mockSignUp.mockResolvedValue(failure({ status: 422, message: 'User already exists. Use another email.' }));
    await render(<SignUpScreen />);

    await fireEvent.changeText(screen.getByLabelText('Full name'), 'Asha Rao');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'asha@company.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password123');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('User already exists. Use another email.'));
  });
});
