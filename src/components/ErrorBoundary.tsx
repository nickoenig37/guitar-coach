// If a page crashes, show a friendly message instead of a blank screen.
import { Component, type ReactNode } from 'react';

interface State { error: Error | null }

export class ErrorBoundary extends Component<{ children: ReactNode; onReset?: () => void }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error) { console.error('Guitar Coach page error:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page">
        <div className="card">
          <h2>😵 Oops, this page tripped over a cable</h2>
          <p>Something went wrong. Your progress is safe.</p>
          <div className="btn-row">
            <button className="btn btn-primary" onClick={() => { this.setState({ error: null }); this.props.onReset?.(); }}>🏠 Back to Home</button>
            <button className="btn" onClick={() => location.reload()}>↻ Reload the app</button>
          </div>
          <p className="muted small">Details: {this.state.error.message}</p>
        </div>
      </div>
    );
  }
}
