import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { parseFirestoreErrorMessage } from '../firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let message = 'An unexpected error occurred while rendering this view.';
    try {
      message = parseFirestoreErrorMessage(error) || message;
    } catch {
      if (error && typeof error.message === 'string' && error.message.trim()) {
        message = error.message;
      }
    }
    return {
      hasError: true,
      message,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught application error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0c141e] flex items-center justify-center p-6">
          <div className="max-w-lg w-full workspace-card rounded-xl p-8">
            <div className="flex items-center gap-3 text-rose-400 mb-4">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-xl font-semibold font-display text-white">
                Unable to load records workspace
              </h1>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              {this.state.message || 'An unexpected error occurred while connecting to the student records database.'}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="action-btn-teal inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-md cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
