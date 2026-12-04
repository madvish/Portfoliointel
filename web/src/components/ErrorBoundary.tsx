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
          className="saas-card mx-auto my-8 max-w-xl border-red-500/40 p-6 text-xs"
        >
          <h2 className="text-sm font-semibold text-red-600 dark:text-[#F06575]">
            Dashboard View Error
          </h2>
          <p className="mt-2 font-normal text-slate-600 dark:text-[#A0AEC0]">{this.state.message}</p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="saas-btn-primary"
            >
              Retry View
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("#/")}
              className="saas-btn-secondary"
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
