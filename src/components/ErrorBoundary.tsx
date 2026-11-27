/**
 * Accessible production error boundary for the whole VayuSaathi workspace.
 *
 * Any render-time exception is contained here instead of unmounting the app
 * into a blank page. The fallback offers a single, clearly labelled recovery
 * action and never exposes stack traces or environment details to the user.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

/** Props accepted by `ErrorBoundary`. */
export interface ErrorBoundaryProps {
  /** Application tree protected by this boundary. */
  children: ReactNode;
}

/** Internal state of `ErrorBoundary`. */
interface ErrorBoundaryState {
  hasError: boolean;
}

/** Props for the accessible fallback panel. */
interface ErrorFallbackProps {
  /** Retry callback wired to the boundary's state reset. */
  onRetry: () => void;
}

/**
 * Render the accessible, user-friendly recovery panel shown after a crash.
 * @param props - Retry callback.
 * @returns The fallback tree.
 */
function ErrorFallback({ onRetry }: ErrorFallbackProps): JSX.Element {
  return (
    <main
      id="main-content"
      role="alert"
      className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center gap-4 px-6 py-12"
    >
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 shadow-card">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-rose-950">
          <ShieldAlert size={22} aria-hidden="true" /> VayuSaathi hit a temporary problem
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-rose-950">
          Your session data is safe. Try again to reload your air-quality plan.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-ink-900 px-5 text-sm font-bold text-white hover:bg-ink-700"
        >
          <RefreshCw size={16} aria-hidden="true" /> Try again
        </button>
      </div>
    </main>
  );
}

/**
 * Contain render errors and present an accessible, user-friendly recovery UI.
 */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  /**
   * Switch to the fallback UI after a descendant throws.
   * @param _error - The thrown error (diagnostics stay in the console).
   * @returns The next boundary state.
   */
  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  /**
   * Log a safe diagnostic for developers without changing the UI copy.
   * @param error - The thrown error.
   * @param info - React component stack metadata.
   * @returns Nothing.
   */
  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[VayuSaathi] render error:', error.message, info.componentStack ?? '');
  }

  /**
   * Retry rendering the protected tree after resetting the error flag.
   * @returns Nothing.
   */
  private retry = (): void => {
    this.setState({ hasError: false });
  };

  /**
   * Render either the protected application or the accessible fallback.
   * @returns The current tree.
   */
  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    return <ErrorFallback onRetry={this.retry} />;
  }
}
