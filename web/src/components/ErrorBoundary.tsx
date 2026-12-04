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
          className="neo-panel mx-auto my-8 max-w-xl border-red-600 p-6 text-xs"
        >
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
            Dashboard View Error
          </h2>
          <p className="mt-2 text-[#2b2b35] dark:text-[#d0d0dc]">{this.state.message}</p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="neo-btn-primary font-mono"
            >
              Retry View
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("#/")}
              className="neo-btn-secondary font-mono"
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
