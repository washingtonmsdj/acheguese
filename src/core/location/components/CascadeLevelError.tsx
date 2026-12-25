/**
 * CascadeLevelError — erro de leitura de um nível da cascata territorial
 * (estado → cidade → bairro) com retry do próprio nível.
 *
 * SSOT: erro de leitura NUNCA vira lista vazia silenciosa; quem consome
 * useLocationCascade/useCityLocalities renderiza este alerta por nível.
 */
export function CascadeLevelError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <p role="alert" className="mt-1 text-xs text-destructive">
      {message}{" "}
      <button type="button" className="underline" onClick={onRetry}>
        Tentar novamente
      </button>
    </p>
  );
}
