import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui';

/**
 * Catches an error while drawing a page, so one broken screen shows a message instead of blanking the whole
 * app: the menu and top bar keep working. Going to another page (resetKey changes) starts fresh.
 */
export class PageErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page failed to draw:', error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-16 max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-card">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-700">
          <AlertTriangle className="h-5 w-5" aria-hidden />
        </span>
        <h2 className="mt-3 text-lg font-semibold text-navy-900">This page couldn’t be shown</h2>
        <p className="mt-1 text-sm text-slate-600">Something on it didn’t load correctly. Try again, or reload the page. If it keeps happening, tell your Servon contact which page it was.</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => this.setState({ error: null })}>
            Try again
          </Button>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}
