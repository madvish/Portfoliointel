import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Keep silent in production; state message renders cleanly in UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="lux-panel mx-auto my-8 max-w-xl border-red-500/40 p-6 text-xs"
        >
          <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
            Dashboard View Error
          </h2>
          <p className="mt-2 text-[#464037] dark:text-[#ccc6ba]">{this.state.message}</p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="lux-btn-primary font-mono"
            >
              Retry View
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("#/")}
              className="lux-btn-secondary font-mono"
            >
              Back to Dashboard
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
