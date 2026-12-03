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
          className="mx-auto my-8 max-w-xl rounded border border-red-500/40 bg-red-500/5 p-5 text-xs"
        >
          <h2 className="font-mono text-sm font-semibold uppercase text-red-600 dark:text-red-400">
            Dashboard View Error
          </h2>
          <p className="mt-2 text-slate-700 dark:text-zinc-300">{this.state.message}</p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="rounded bg-sky-600 px-3 py-1.5 font-mono text-xs font-medium text-white hover:bg-sky-500"
            >
              Retry View
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("#/")}
              className="rounded border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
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
