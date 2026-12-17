/**
 * ErrorBoundary canônico da aplicação.
 *
 * Responsabilidade única para erros de renderização React:
 * - captura e observabilidade;
 * - fallback visual consistente;
 * - reset opcional controlado pelo consumidor.
 */

import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { captureSentryException } from "@/shared/config/sentryClient";
import { logger } from "@/shared/utils/logger";
import { navigateToSafeRedirect } from "@/shared/utils/safeRedirect";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  onReset?: () => void;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    const context = {
      component: "ErrorBoundary",
      action: "componentDidCatch",
      componentStack: errorInfo.componentStack,
    };

    if (import.meta.env.DEV) {
      logger.error("ErrorBoundary caught an error:", error, context);
    } else {
      captureSentryException(error, context);
    }

    this.props.onError?.(error, errorInfo);

    // O fallback ainda não montou neste ponto; foca o título no frame
    // seguinte para leitor de tela/teclado receberem o desfecho.
    requestAnimationFrame(() => {
      this.headingRef?.focus();
    });
  }

  private headingRef: HTMLHeadingElement | null = null;

  private handleReset = (): void => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  private handleGoHome = (): void => {
    navigateToSafeRedirect("/", { context: "error-boundary-home" });
  };

  render(): ReactNode {
    const { error } = this.state;

    if (!error) {
      return this.props.children;
    }

    if (this.props.fallback) {
      return this.props.fallback;
    }

    return (
      <div
        className="min-h-screen flex items-center justify-center bg-background p-4"
        role="alert"
        aria-live="assertive"
        aria-describedby="error-boundary-hint"
      >
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center space-y-6">
          <div className="flex justify-center">
            <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center">
              <AlertTriangle className="w-8 h-8 text-destructive" aria-hidden="true" />
            </div>
          </div>

          <div className="space-y-2">
            <h1
              ref={(node) => {
                this.headingRef = node;
              }}
              tabIndex={-1}
              className="text-2xl font-bold text-foreground focus-visible:outline-none"
            >
              Algo deu errado
            </h1>
            <p id="error-boundary-hint" className="text-sm text-muted-foreground">
              Encontramos um erro inesperado nesta tela. Não presuma que ele
              já foi registrado: tente novamente ou volte para o início e, se
              persistir, relate pelo canal de contato.
            </p>
          </div>

          {import.meta.env.DEV && (
            <details className="bg-muted/50 rounded-lg p-4 text-left">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Detalhes do erro
              </summary>
              <pre className="mt-2 text-xs text-destructive whitespace-pre-wrap break-words">
                {error.stack ?? error.message}
              </pre>
            </details>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <Button
              onClick={this.handleReset}
              variant="outline"
              className="min-h-11 flex-1 gap-2"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Tentar novamente
            </Button>
            <Button onClick={this.handleGoHome} className="min-h-11 flex-1 gap-2">
              <Home className="w-4 h-4" aria-hidden="true" />
              Ir para início
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
