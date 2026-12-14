/**
 * Declaração ambiente mínima do runtime Deno para o typecheck de testes.
 *
 * Testes importam módulos de `supabase/functions/_shared/` (ex.: security.ts),
 * que rodam no Deno das Edge Functions — onde o global `Deno` é real. No
 * grafo do `tsconfig.test.json` não há lib do Deno, então só o recorte
 * efetivamente usado por esses módulos é declarado aqui, com as assinaturas
 * reais da API (env.get, openKv e o Kv de compare-and-set do rate limit).
 * Não é um substituto da lib completa: uso novo de `Deno.*` em _shared deve
 * estender esta declaração com a assinatura real, nunca com `any`.
 */

declare namespace Deno {
  type KvKeyPart = Uint8Array | string | number | bigint | boolean;
  type KvKey = readonly KvKeyPart[];

  type KvEntryMaybe<T> =
    | { key: KvKey; value: T; versionstamp: string }
    | { key: KvKey; value: null; versionstamp: null };

  interface AtomicOperation {
    check(...entries: KvEntryMaybe<unknown>[]): AtomicOperation;
    set(
      key: KvKey,
      value: unknown,
      options?: { expireIn?: number },
    ): AtomicOperation;
    commit(): Promise<{ ok: true; versionstamp: string } | { ok: false }>;
  }

  interface Kv {
    get<T = unknown>(key: KvKey): Promise<KvEntryMaybe<T>>;
    atomic(): AtomicOperation;
  }
}

declare const Deno: {
  env: {
    get(name: string): string | undefined;
  };
  openKv(path?: string): Promise<Deno.Kv>;
};
