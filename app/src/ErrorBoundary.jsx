import { Component } from 'react';
import { api } from './api.js';

/** If the interface ever crashes, show a calm recovery screen instead of a blank window. Data is untouched. */
export class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { api.logError?.('render', `${error?.stack || error}\n${info?.componentStack || ''}`); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <div className="crash-card">
          <h1>Something went wrong</h1>
          <p className="muted">Your workspaces are safe. Reload Deskspace to carry on. The details were saved to a log on this computer.</p>
          <button className="btn btn-primary" onClick={() => location.reload()}>Reload Deskspace</button>
        </div>
      </div>
    );
  }
}
