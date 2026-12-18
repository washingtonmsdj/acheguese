/**
 * SSOT do guard de envio de DM (duplo clique / Enter+clique / retry manual).
 *
 * As RPCs de envio (`send_community_direct_message`,
 * `send_business_direct_message`, `send_classified_message`) não aceitam
 * chave de idempotência nem `client_message_id`: sem este guard, dois
 * submits antes do re-render (o estado `sending` do React é assíncrono)
 * disparam duas chamadas e duplicam a mensagem no servidor.
 *
 * O guard é síncrono e por chave (perfil+thread/composer): a primeira
 * chamada adquire a chave antes de qualquer `await`; uma segunda chamada
 * concorrente com a mesma chave é rejeitada como duplicada sem executar
 * a tarefa — e sem fingir sucesso (quem chama decide manter o rascunho).
 * Erro da tarefa propaga e libera a chave, permitindo tentar de novo.
 */
export type DmSendOutcome<T> =
  | { status: "completed"; value: T }
  | { status: "duplicate" };

export interface DmSendGuard {
  /** Adquire a chave sincronamente; `null` se já houver envio em curso. */
  tryAcquire(key: string): (() => void) | null;
  isInFlight(key: string): boolean;
  runExclusive<T>(
    key: string,
    task: () => Promise<T> | T,
  ): Promise<DmSendOutcome<T>>;
}

export function createDmSendGuard(): DmSendGuard {
  const inFlight = new Set<string>();

  const tryAcquire = (key: string): (() => void) | null => {
    if (inFlight.has(key)) return null;
    inFlight.add(key);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      inFlight.delete(key);
    };
  };

  return {
    tryAcquire,
    isInFlight: (key) => inFlight.has(key),
    async runExclusive<T>(
      key: string,
      task: () => Promise<T> | T,
    ): Promise<DmSendOutcome<T>> {
      const release = tryAcquire(key);
      if (!release) return { status: "duplicate" };
      try {
        return { status: "completed", value: await task() };
      } finally {
        release();
      }
    },
  };
}
