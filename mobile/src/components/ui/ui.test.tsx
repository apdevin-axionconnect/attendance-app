import { fireEvent, render, screen } from '@testing-library/react-native';

import { Badge } from './badge';
import { Button } from './button';
import { EmptyState } from './empty-state';
import { ErrorBanner } from './error-banner';
import { LoadState } from './load-state';
import { TextField } from './text-field';

describe('Button', () => {
  test('calls onPress when tapped', async () => {
    const onPress = jest.fn();
    await render(<Button label="Sign in" onPress={onPress} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('while loading it cannot be tapped again, which prevents a double submit', async () => {
    const onPress = jest.fn();
    await render(<Button label="Sign in" onPress={onPress} loading />);
    const button = screen.getByRole('button', { name: 'Sign in' });

    await fireEvent.press(button);

    expect(onPress).not.toHaveBeenCalled();
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
  });

  test('a disabled button ignores taps', async () => {
    const onPress = jest.fn();
    await render(<Button label="Clock in" onPress={onPress} disabled />);

    await fireEvent.press(screen.getByRole('button', { name: 'Clock in' }));

    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('TextField', () => {
  test('shows its label and passes typing on', async () => {
    const onChangeText = jest.fn();
    await render(<TextField label="Email" value="" onChangeText={onChangeText} />);

    await fireEvent.changeText(screen.getByLabelText('Email'), 'asha@company.com');

    expect(screen.getByText('Email')).toBeOnTheScreen();
    expect(onChangeText).toHaveBeenCalledWith('asha@company.com');
  });

  test('shows the error message under the field', async () => {
    await render(<TextField label="Email" value="x" onChangeText={jest.fn()} error="Enter a valid email address." />);

    expect(screen.getByText('Enter a valid email address.')).toBeOnTheScreen();
  });

  test('a password is hidden until Show is tapped', async () => {
    await render(<TextField label="Password" value="secret123" onChangeText={jest.fn()} isPassword />);
    const input = screen.getByLabelText('Password');
    expect(input.props.secureTextEntry).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));

    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeOnTheScreen();
  });
});

describe('ErrorBanner', () => {
  test('shows the message as an alert', async () => {
    await render(<ErrorBanner message="Invalid email or password" />);

    expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  test('draws nothing when there is no message', async () => {
    await render(<ErrorBanner message={null} />);

    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('LoadState', () => {
  test('shows a spinner while loading', async () => {
    await render(<LoadState isLoading error={null} onRetry={jest.fn()} />);

    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
  });

  test('shows the error with a Try again button that retries', async () => {
    const onRetry = jest.fn();
    await render(<LoadState isLoading={false} error="Can't reach the server." onRetry={onRetry} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText("Can't reach the server.")).toBeOnTheScreen();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('draws nothing once the data is ready', async () => {
    await render(<LoadState isLoading={false} error={null} onRetry={jest.fn()} />);

    expect(screen.queryByLabelText('Loading')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Badge and EmptyState', () => {
  test('a badge shows its label', async () => {
    await render(<Badge label="Flagged" tone="warning" />);

    expect(screen.getByText('Flagged')).toBeOnTheScreen();
  });

  test('an empty state explains what is missing and what to do', async () => {
    await render(<EmptyState icon="location-outline" title="No sites yet" message="Tap Add site to create one." />);

    expect(screen.getByText('No sites yet')).toBeOnTheScreen();
    expect(screen.getByText('Tap Add site to create one.')).toBeOnTheScreen();
  });
});
