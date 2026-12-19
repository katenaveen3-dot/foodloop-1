import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error): void {
    console.error('FoodLoop boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAFBF9] dark:bg-[#0D130F] px-6 py-16">
          <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141D17] p-8 text-center">
            <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-orange-50 dark:bg-orange-950/40 text-orange-600 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-stone-900 dark:text-stone-100 mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400 mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#166534] text-white text-sm font-medium hover:bg-[#15803d] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload FoodLoop
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
