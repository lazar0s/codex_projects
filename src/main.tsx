import { Component, type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

class AppBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="p-8 text-center" role="alert">
        <h1 className="text-xl font-bold">Setlist Studio could not load this view</h1>
        <p className="my-4">
          Retry or open your library. Keep this browser’s local data until you have a backup.
        </p>
        <button className="p-3 text-amber-400" onClick={() => location.reload()}>
          Retry
        </button>
        <button
          className="p-3 text-amber-400"
          onClick={() => {
            location.hash = '/songs';
            location.reload();
          }}
        >
          Open Library
        </button>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppBoundary>
      <App />
    </AppBoundary>
  </StrictMode>,
);
