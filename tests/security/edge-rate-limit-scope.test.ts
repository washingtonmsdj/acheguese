import { describe, expect, it } from "vitest";
import {
  checkRateLimit,
  rateLimitMiddleware,
  resolveRateLimitScope,
} from "../../supabase/functions/_shared/security.ts";

// Desenho do perimetro: modulo compartilhado, balde por
// funcao + limite + janela + IP. Um contador unico por IP faria os
// limiares heterogeneos (8/min login, 600/min webhook, 5/h export,
// 3/24h exclusao) colidirem na primeira janela aberta.
// Na VM nao ha Deno KV: o fallback em memoria por instancia exerce a
// mesma semantica de balde que o caminho KV.

// O modulo e Deno; na VM o 429 monta headers CORS via Deno.env e o
// contador cai no fallback em memoria (openKv indisponivel).
Object.assign(globalThis, {
  Deno: {
    env: { get: () => undefined },
    openKv: async () => {
      throw new Error("KV indisponivel na VM");
    },
  },
});

function req(fn: string, ip?: string): Request {
  return new Request(`https://project.supabase.co/functions/v1/${fn}`, {
    method: "POST",
    headers: ip ? { "cf-connecting-ip": ip } : {},
  });
}

describe("rate limit de perimetro — baldes por funcao", () => {
  it("resolve o escopo do caminho da funcao, sem entrada do cliente", () => {
    expect(resolveRateLimitScope(req("auth-username-login"))).toBe(
      "auth-username-login",
    );
    expect(
      resolveRateLimitScope(
        new Request("https://project.supabase.co/functions/v1/profile-rpc/extra"),
      ),
    ).toBe("profile-rpc");
    expect(resolveRateLimitScope(new Request("https://example.test/"))).toBe(
      "edge",
    );
  });

  it("esgotar uma funcao nao tranca outra do mesmo IP", async () => {
    const ip = "203.0.113.10";
    expect(await rateLimitMiddleware(req("auth-username-login", ip), 2, 60_000)).toBeNull();
    expect(await rateLimitMiddleware(req("auth-username-login", ip), 2, 60_000)).toBeNull();
    const blocked = await rateLimitMiddleware(req("auth-username-login", ip), 2, 60_000);
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBeTruthy();
    // Mesmo IP, outra funcao e outra janela: balde proprio.
    expect(await rateLimitMiddleware(req("profile-rpc", ip), 2, 60_000)).toBeNull();
    expect(
      await rateLimitMiddleware(req("user-delete-account", ip), 3, 86_400_000),
    ).toBeNull();
  });

  it("mesma funcao com janela diferente nao herda a janela aberta", async () => {
    const ip = "203.0.113.11";
    expect(await rateLimitMiddleware(req("user-export-data", ip), 1, 3_600_000)).toBeNull();
    expect(
      (await rateLimitMiddleware(req("user-export-data", ip), 1, 3_600_000))?.status,
    ).toBe(429);
    expect(await rateLimitMiddleware(req("user-export-data", ip), 1, 60_000)).toBeNull();
  });

  it("IPv6 agrega no /64 e IPv4-mapeado volta ao IPv4", async () => {
    expect(await rateLimitMiddleware(req("profile-rpc", "2001:db8:1:2::1"), 1, 60_000)).toBeNull();
    // Rotacionar o host dentro do mesmo /64 nao cria balde novo.
    expect(
      (await rateLimitMiddleware(req("profile-rpc", "2001:db8:1:2:ffff::9"), 1, 60_000))
        ?.status,
    ).toBe(429);
    // Outro /64 e outra origem.
    expect(await rateLimitMiddleware(req("profile-rpc", "2001:db8:1:3::1"), 1, 60_000)).toBeNull();

    expect(await rateLimitMiddleware(req("session-rpc", "203.0.113.12"), 1, 60_000)).toBeNull();
    expect(
      (await rateLimitMiddleware(req("session-rpc", "::ffff:203.0.113.12"), 1, 60_000))
        ?.status,
    ).toBe(429);
  });

  it("sem IP valido o balde unknown e por funcao, nao global", async () => {
    expect(await rateLimitMiddleware(req("contact-rpc"), 1, 60_000)).toBeNull();
    expect((await rateLimitMiddleware(req("contact-rpc"), 1, 60_000))?.status).toBe(429);
    expect(await rateLimitMiddleware(req("event-rpc"), 1, 60_000)).toBeNull();
  });

  it("politica invalida fecha em vez de virar janela zero sem limite", async () => {
    const ip = "203.0.113.13";
    expect((await rateLimitMiddleware(req("profile-rpc", ip), 100, 0))?.status).toBe(429);
    expect((await rateLimitMiddleware(req("profile-rpc", ip), 0, 60_000))?.status).toBe(429);
    expect((await checkRateLimit("", 10, 60_000)).allowed).toBe(false);
    expect((await checkRateLimit("x", Number.NaN, 60_000)).allowed).toBe(false);
  });
});
