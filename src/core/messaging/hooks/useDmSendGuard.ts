import { useCallback, useRef, useState } from "react";

import {
  createDmSendGuard,
  type DmSendOutcome,
} from "@/core/messaging/sendGuard";

/**
 * Liga o guard síncrono de envio de DM ao estado de UI: `isSending(key)`
 * desabilita composer/botão durante o envio, mas quem realmente bloqueia
 * o duplo clique é a aquisição síncrona da chave em `runSend` (o estado
 * sozinho não bloqueia dois submits antes do re-render).
 */
export function useDmSendGuard() {
  const guardRef = useRef(createDmSendGuard());
  const [sendingKeys, setSendingKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const runSend = useCallback(
    async <T>(
      key: string,
      task: () => Promise<T> | T,
    ): Promise<DmSendOutcome<T>> => {
      const release = guardRef.current.tryAcquire(key);
      if (!release) return { status: "duplicate" };
      setSendingKeys((current) => new Set(current).add(key));
      try {
        return { status: "completed", value: await task() };
      } finally {
        release();
        setSendingKeys((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
    },
    [],
  );

  const isSending = useCallback(
    (key: string) => sendingKeys.has(key),
    [sendingKeys],
  );

  return { runSend, isSending };
}
