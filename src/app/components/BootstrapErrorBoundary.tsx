import { Component, type ErrorInfo, type ReactNode } from "react";

interface BootstrapErrorBoundaryProps {
  children: ReactNode;
}

interface BootstrapErrorBoundaryState {
  error: Error | null;
}

export class BootstrapErrorBoundary extends Component<
  BootstrapErrorBoundaryProps,
  BootstrapErrorBoundaryState
> {
  state: BootstrapErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BootstrapErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error("Bootstrap failed:", error, errorInfo);
      return;
    }

    void import("@/shared/config/sentry.config")
      .then(({ captureSentryException }) => {
        captureSentryException(error, {
          surface: "bootstrap",
          componentStack: errorInfo.componentStack ?? "",
        });
      })
      .catch(() => undefined);
  }

  render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <main
        className="flex min-h-screen items-center justify-center bg-territory-canvas px-4 text-territory-ink"
        role="alert"
        aria-live="assertive"
      >
        <div className="w-full max-w-md rounded-2xl border border-territory-border bg-territory-surface p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold text-territory-ink">
            Não foi possível iniciar o Achegue-se
          </h1>
          <p id="bootstrap-error-hint" className="mt-2 text-sm text-territory-muted">
            A tela não foi carregada. Não presuma que sua sessão ou seus dados
            foram afetados: recarregue a página para tentar novamente.
          </p>
          <button
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-territory-brand px-4 text-sm font-medium text-territory-on-image transition-colors hover:bg-territory-brand/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/40"
            type="button"
            aria-describedby="bootstrap-error-hint"
            onClick={() => window.location.reload()}
          >
            Recarregar
          </button>
        </div>
      </main>
    );
  }
}
