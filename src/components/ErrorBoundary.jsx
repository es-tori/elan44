import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Erreur non rattrapée :', error, info);
  }

  reload = () => {
    this.setState({ error: null });
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl shadow-sm p-6 text-center">
            <div className="w-12 h-12 mx-auto rounded-full bg-amber-100 flex items-center justify-center mb-4">
              <svg className="w-6 h-6 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01M5 19h14a2 2 0 001.74-3L13.74 4a2 2 0 00-3.48 0L3.26 16A2 2 0 005 19z" />
              </svg>
            </div>
            <h1 className="text-lg font-semibold text-slate-900">Une erreur est survenue</h1>
            <p className="text-sm text-slate-500 mt-1">
              L'application a rencontré un problème inattendu. Rechargez la page pour réessayer.
            </p>
            {this.state.error?.message && (
              <pre className="mt-3 text-left text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 text-red-600 overflow-x-auto">
                {this.state.error.message}
              </pre>
            )}
            <button
              onClick={this.reload}
              className="mt-4 h-10 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              Recharger
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}