import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';

/**
 * Alerta de falha de leitura de eventos (onda 288B, erro != vazio):
 * os serviços propagam o erro; o consumidor mostra este alerta + retry
 * em vez do estado vazio ("nenhum evento" falso). Com dados anteriores
 * em cache (stale), eles continuam visíveis e o texto avisa que podem
 * estar desatualizados.
 */
export function EventsReadErrorBanner({
  message,
  hasStaleData = false,
  onRetry,
}: {
  message: string;
  hasStaleData?: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-7xl flex-col items-start gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
    >
      <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <p className="text-sm text-foreground">
          {message}
          {hasStaleData
            ? ' Exibindo os últimos dados carregados, que podem estar desatualizados.'
            : ''}
        </p>
      </div>
      <Button variant="outline" className="gap-2" onClick={onRetry}>
        <RefreshCw className="h-4 w-4" />
        Tentar novamente
      </Button>
    </div>
  );
}
