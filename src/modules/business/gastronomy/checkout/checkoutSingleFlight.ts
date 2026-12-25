/**
 * checkoutSingleFlight - idempotencia do clique no cliente (onda 285A).
 *
 * Defeito na base: `checkout` era o `mutateAsync` cru. O botao so
 * desabilita apos o re-render com `isPending` (e o Sheet nem conferia
 * no handler), entao duplo clique/toque, Enter+clique ou duas
 * superficies montadas disparavam dois `createOrder` = dois pedidos.
 *
 * Aqui a submissao e single-flight por fingerprint do pedido: a
 * segunda chamada identica enquanto a primeira esta em voo recebe a
 * MESMA promise (mesmo pedido, sem duplicar); chamada diferente em
 * voo e recusada com erro honesto. Ao concluir (sucesso ou falha) a
 * trava libera - retry apos falha continua possivel.
 *
 * Limite honesto: se o servidor criou o pedido mas a resposta se
 * perdeu (timeout), o retry ainda pode duplicar. Isso so fecha com
 * chave de idempotencia autoritativa no servidor (RPC/Edge), bloqueio
 * registrado fora desta lane - o cliente nao inventa essa garantia.
 */

interface InFlightCheckout<T> {
  fingerprint: string;
  promise: Promise<T>;
}

let inFlight: InFlightCheckout<unknown> | null = null;

export function runSingleFlightCheckout<T>(
  fingerprint: string,
  submit: () => Promise<T>,
): Promise<T> {
  if (inFlight) {
    if (inFlight.fingerprint === fingerprint) {
      return inFlight.promise as Promise<T>;
    }
    return Promise.reject(
      new Error(
        "Ja existe um pedido sendo enviado. Aguarde a conclusao antes de tentar novamente.",
      ),
    );
  }

  const promise = (async () => submit())();
  inFlight = { fingerprint, promise };
  const release = () => {
    if (inFlight?.promise === promise) inFlight = null;
  };
  promise.then(release, release);
  return promise;
}

/** Apenas para testes: garante isolamento entre casos. */
export function resetSingleFlightCheckoutForTests(): void {
  inFlight = null;
}
