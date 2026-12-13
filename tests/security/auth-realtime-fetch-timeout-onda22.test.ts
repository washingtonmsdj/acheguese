import { describe, expect, it, vi, afterEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import {
  AUTH_USERNAME_LOGIN_TIMEOUT_MS,
  AuthService,
} from "../../src/core/auth/services/AuthService.ts";
import {
  PUBLIC_VIEW_TRACKING_TIMEOUT_MS,
  PublicViewTrackingService,
} from "../../src/core/analytics/services/PublicViewTrackingService.ts";
import { PRIVACY_EXPORT_TIMEOUT_MS } from "../../src/core/privacy/services/PrivacySettingsService.ts";

// Onda 22: prazos fora da fábrica do cliente Supabase.
// - Auth REST do cliente (GoTrue: token, refresh, setSession) passa pelo
//   fetch global do createClient — a fábrica da onda 21. Provado na
//   auditoria: o supabase-js injeta `fetch: this.fetch` nos subclientes.
// - Realtime não usa fetch pro transporte (WebSocket) e os prazos são da
//   biblioteca, finitos por padrão: push/join 10s (DEFAULT_TIMEOUT),
//   heartbeat 25s, reconnect com backoff [1s, 2s, 5s, 10s]; o broadcast
//   HTTP da biblioteca já usa AbortController com prazo
//   (_fetchWithTimeout) e o RealtimeService do app já declara
//   BROADCAST_SUBSCRIBE_TIMEOUT_MS. Nada a corrigir — trava abaixo.
// - O que escapava: os 3 POSTs diretos pra Edge Function própria (a
//   allowlist exata da onda 17) chamavam fetch cru SEM signal — corpo
//   limitado desde a onda 17, tempo ilimitado até esta onda. Login por
//   usuário pendurava pra sempre, o tracking aguardado idem, e a
//   exportação LGPD prendia a vaga de exportação em voo.
const read = (path: string) => readFileSync(path, "utf8");

function codeOnly(source: string): string {
  return source
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return (
        !trimmed.startsWith("*") &&
        !trimmed.startsWith("/*") &&
        !trimmed.startsWith("//")
      );
    })
    .join("\n");
}

function srcSources(): { path: string; source: string }[] {
  const out: { path: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (
        (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
        !entry.includes(".spec.") &&
        !entry.includes(".test.") &&
        !full.includes("__tests__")
      ) {
        out.push({ path: full, source: read(full) });
      }
    }
  };
  walk("src");
  return out;
}

const RAW_FETCH = /(?<![\w.])fetch\s*\(/g;
const DIRECT_FUNCTION_POSTS = [
  "src/core/auth/services/AuthService.ts",
  "src/core/analytics/services/PublicViewTrackingService.ts",
  "src/core/privacy/services/PrivacySettingsService.ts",
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("onda 22: prazos de Auth/Realtime fora da fábrica", () => {
  it("constantes declaradas: login 30s, tracking 10s, exportação 300s", () => {
    expect(AUTH_USERNAME_LOGIN_TIMEOUT_MS).toBe(30_000);
    expect(PUBLIC_VIEW_TRACKING_TIMEOUT_MS).toBe(10_000);
    expect(PRIVACY_EXPORT_TIMEOUT_MS).toBe(300_000);
  });

  it("todo fetch cru de src/ é um dos 3 POSTs pra função própria e todos têm AbortSignal.timeout", () => {
    const withRawFetch = srcSources()
      .filter(({ source }) => /(?<![\w.])fetch\s*\(/.test(codeOnly(source)))
      .map(({ path }) => relative(".", path).split("\\").join("/"));
    expect(withRawFetch.sort()).toEqual([...DIRECT_FUNCTION_POSTS].sort());

    for (const path of DIRECT_FUNCTION_POSTS) {
      const source = codeOnly(read(path));
      const fetches = source.match(RAW_FETCH) ?? [];
      const timeouts = source.match(/AbortSignal\.timeout\(/g) ?? [];
      expect(fetches.length, path).toBeGreaterThan(0);
      expect(timeouts.length, path).toBe(fetches.length);
    }
  });

  it("login por usuário envia signal vivo de prazo pro fetch da função", async () => {
    let capturedInit: RequestInit | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        capturedInit = init;
        return new Response(JSON.stringify({ error: "Credenciais inválidas" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    await expect(
      AuthService.signInWithUsername({
        username: "usuario.teste",
        password: "senha-teste",
      } as never),
    ).rejects.toThrow("Credenciais inválidas");

    expect(capturedInit?.signal).toBeInstanceOf(AbortSignal);
    expect(capturedInit?.signal?.aborted).toBe(false);
  });

  it("tracking de view pública envia signal vivo de prazo pro fetch da função", async () => {
    let capturedInit: RequestInit | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        capturedInit = init;
        return new Response(null, { status: 200 });
      }),
    );

    await PublicViewTrackingService.track("business", "empresa-1");

    expect(capturedInit?.signal).toBeInstanceOf(AbortSignal);
    expect(capturedInit?.signal?.aborted).toBe(false);
  });

  it("Realtime/Auth do cliente seguem na fábrica: sem WebSocket, RealtimeClient ou GoTrueClient próprios em src/", () => {
    const offenders = srcSources()
      .filter(({ source }) =>
        /new WebSocket|new RealtimeClient|new GoTrueClient/.test(
          codeOnly(source),
        ),
      )
      .map(({ path }) => relative(".", path).split("\\").join("/"));
    expect(offenders).toEqual([]);
  });

  it("createClient não sobrescreve os prazos do Realtime da biblioteca", () => {
    const source = codeOnly(read("src/integrations/supabase/supabase.ts"));
    // Sem bloco realtime: valem os padrões finitos da biblioteca
    // (timeout 10s, heartbeat 25s, reconnect com backoff). Declarar
    // realtime aqui exige revisitar esta trava com os valores novos.
    expect(source).not.toContain("realtime:");
    expect(source).toContain("createSupabaseApiKeySafeFetch");
  });

  it("RealtimeService mantém o prazo próprio de subscribe de broadcast", () => {
    const source = codeOnly(
      read("src/core/realtime/services/RealtimeService.ts"),
    );
    expect(source).toContain("BROADCAST_SUBSCRIBE_TIMEOUT_MS = 5_000");
    expect(source).toContain("BROADCAST_SUBSCRIBE_TIMEOUT_MS)");
  });
});
