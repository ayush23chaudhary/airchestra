import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error interrupted this workspace.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AirStrings] Unhandled UI error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#0D0E12] p-6 text-[#F3F0E9]">
        <div className="max-w-md space-y-4 rounded-2xl border border-[#E47878]/35 bg-[#17191F] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#E47878]/15 text-[#E47878]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h1 className="font-display text-3xl leading-none">Something went wrong</h1>
          <p className="text-xs leading-relaxed text-[#9599A5]">{this.state.message}</p>
          <p className="text-[11px] text-[#9599A5]">
            Your saved instruments, library items, and practice history remain safe in local browser storage.
          </p>
          <div className="flex justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reload Studio
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.assign('/');
              }}
              className="rounded-xl border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-4 py-2 text-xs text-[#F3F0E9]"
            >
              Go Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
