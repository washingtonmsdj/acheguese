import { useEffect, useRef, useState } from "react";

/**
 * Texto cru de uma lista separada por vírgula (Especialidades/Facilidades).
 *
 * O valor canônico no formulário é `string[]`, mas derivar o texto do input
 * com `join(", ")` e re-parsear a cada tecla apaga a vírgula/espaço final
 * enquanto a pessoa digita o próximo item ("wifi, " vira "wifi"). Por isso
 * o texto digitado vive aqui, cru, e só é parseado no blur (ou num flush
 * explícito antes de salvar) via `commit`.
 */

export function parseCommaList(text: string): string[] {
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatCommaList(items: readonly string[] | undefined): string {
  return (items ?? []).join(", ");
}

export interface UseCommaListTextOptions {
  /** Valor canônico atual (ex.: `form.watch("especialidades")`). */
  value: readonly string[] | undefined;
  /** Recebe a lista parseada no blur/flush; quem chama marca dirty. */
  onCommit: (items: string[]) => void;
  /**
   * Identidade do registro editado (ex.: businessId). Ao trocar, o texto é
   * ressincronizado à força, descartando texto cru do registro anterior.
   */
  resetKey?: string | null;
}

export interface CommaListText {
  text: string;
  onChange: (nextText: string) => void;
  onBlur: () => void;
  /** Parseia e commita o texto cru atual (ex.: antes de salvar via Enter). */
  commit: () => void;
  /**
   * Há texto cru ainda não parseado divergindo do valor canônico. Deve
   * contar como alteração não salva (ex.: bloquear re-hidratação do form),
   * já que o dirty do formulário só muda no commit.
   */
  hasUncommittedText: boolean;
}

export function useCommaListText({
  value,
  onCommit,
  resetKey,
}: UseCommaListTextOptions): CommaListText {
  const [text, setText] = useState(() => formatCommaList(value));
  const valueKey = JSON.stringify(value ?? []);
  const lastValueKeyRef = useRef(valueKey);
  const lastResetKeyRef = useRef(resetKey);
  const uncommittedRef = useRef(false);
  // onCommit muda a cada render do pai; o commit usa sempre o mais recente.
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  useEffect(() => {
    if (lastResetKeyRef.current !== resetKey) {
      lastResetKeyRef.current = resetKey;
      lastValueKeyRef.current = valueKey;
      uncommittedRef.current = false;
      setText(formatCommaList(value));
      return;
    }
    if (lastValueKeyRef.current === valueKey) return;
    lastValueKeyRef.current = valueKey;
    // Mudança externa (hidratação/refetch) só sobrescreve o texto se não há
    // digitação crua pendente; o eco do próprio commit já normalizou o texto.
    if (!uncommittedRef.current) {
      setText(formatCommaList(value));
    }
    // valueKey resume `value`; incluir `value` re-dispararia a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueKey, resetKey]);

  const commit = () => {
    const items = parseCommaList(text);
    uncommittedRef.current = false;
    setText(formatCommaList(items));
    onCommitRef.current(items);
  };

  return {
    text,
    onChange: (nextText) => {
      uncommittedRef.current = nextText !== formatCommaList(value);
      setText(nextText);
    },
    onBlur: commit,
    commit,
    hasUncommittedText: text !== formatCommaList(value),
  };
}
