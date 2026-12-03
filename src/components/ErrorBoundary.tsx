import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface State {
  error: Error | null;
}

/**
 * يمنع أن يتحول خطأ في شاشة واحدة إلى صفحة فارغة: يعرض رسالة عربية مع إعادة المحاولة.
 * يُعاد تعيينه تلقائياً عند الانتقال لشاشة أخرى (resetKey = المسار).
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen error:', error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4">
        <div className="card w-full max-w-sm space-y-4 text-center">
          <AlertTriangle className="mx-auto h-12 w-12 text-loss" />
          <h1 className="text-lg font-extrabold">حدث خطأ غير متوقع في هذه الشاشة</h1>
          <p className="text-sm text-muted">بياناتك محفوظة. جرّب إعادة المحاولة، وإن تكرر الخطأ أرسل هذه الرسالة للدعم:</p>
          <p className="break-words rounded-xl bg-fg/5 p-2 text-xs text-muted" dir="ltr">
            {this.state.error.message}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary" onClick={() => this.setState({ error: null })}>
              <RefreshCw className="icon-sm" /> إعادة المحاولة
            </button>
            <a href="/" className="btn-ghost">
              <Home className="icon-sm" /> الرئيسية
            </a>
          </div>
        </div>
      </div>
    );
  }
}
