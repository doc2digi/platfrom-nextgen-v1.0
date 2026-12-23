import { Component, type ReactNode } from 'react';

export class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <main className="mx-auto max-w-lg p-8" role="alert">
      <h1 className="text-xl font-bold">This page could not be opened.</h1>
      <p className="mt-3">Check your connection, then reload to try again.</p>
      <button type="button" className="mt-4 rounded-xl bg-[#fc7303] px-4 py-2 font-bold text-white" onClick={() => window.location.reload()}>Reload page</button>
    </main>;
    return this.props.children;
  }
}
