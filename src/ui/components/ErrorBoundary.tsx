import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  onReset: () => void;
}

/** Keeps the top bar usable if a page fails, and offers a way back to a working state. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="note-box" role="alert">
        <p>This page could not be shown: {this.state.error.message}</p>
        <button
          onClick={() => {
            this.props.onReset();
            this.setState({ error: null });
          }}
        >
          Start over
        </button>
      </div>
    );
  }
}
