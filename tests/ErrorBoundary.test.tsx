import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary from '../src/components/ErrorBoundary';

/** Controls whether the test child throws on its current mount. */
let shouldThrow = false;

/**
 * Child component used to trigger and then recover from an error.
 * @returns Either a thrown error or safe content.
 */
function FlakyChild(): JSX.Element {
  if (shouldThrow) throw new Error('synthetic render failure');
  return <p>Safe workspace content</p>;
}

beforeEach(() => {
  shouldThrow = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('renders protected children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <FlakyChild />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Safe workspace content')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders an accessible recovery fallback when a child throws', () => {
    shouldThrow = true;
    render(
      <ErrorBoundary>
        <FlakyChild />
      </ErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('heading', { name: /temporary problem/i })).toBeInTheDocument();
    expect(screen.getByText(/your session data is safe/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.queryByText('Safe workspace content')).not.toBeInTheDocument();
  });

  it('logs a safe diagnostic without leaking the component stack to the UI', () => {
    shouldThrow = true;
    render(
      <ErrorBoundary>
        <FlakyChild />
      </ErrorBoundary>,
    );

    expect(console.error).toHaveBeenCalledWith(
      '[VayuSaathi] render error:',
      'synthetic render failure',
      expect.any(String),
    );
    expect(screen.getByRole('alert').textContent).not.toContain('synthetic render failure');
  });

  it('recovers the original tree when the retry button is activated', () => {
    shouldThrow = true;
    render(
      <ErrorBoundary>
        <FlakyChild />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(screen.getByText('Safe workspace content')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
