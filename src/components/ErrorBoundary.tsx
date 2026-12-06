import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let display = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(display) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed === 'object' && parsed.error) {
        display = `Firestore ${parsed.operationType || 'operation'} failed (${parsed.path || 'unknown path'}): ${parsed.error}`;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message: display };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f1f3f6] dark:bg-[#131417] text-[#181a1f] dark:text-[#f0f2f5] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded border border-[#cf222e]/40 bg-white dark:bg-[#1e1f26] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#cf222e] dark:text-[#ff7b72]">
              Something went wrong
            </h2>
            <p className="text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="h-8 px-3 rounded bg-[#238636] text-white text-xs font-medium cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
