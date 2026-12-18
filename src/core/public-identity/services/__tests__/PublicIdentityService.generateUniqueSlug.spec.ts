import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicIdentityService } from "../PublicIdentityService";
import { BusinessIdentityPolicy } from "../../policies/BusinessIdentityPolicy";
import type { IdentityAdapter } from "../../domain/IdentityAdapter";

/**
 * Caracterização de generateUniqueSlug (business) via SSOT
 * PublicIdentityService.generateAvailableIdentifier: erro de leitura
 * nunca vira "disponível" nem "colisão", e nome longo não pode
 * inviabilizar a criação sem slug explícito.
 */
const policy = new BusinessIdentityPolicy();

function registerAdapter(overrides: Partial<IdentityAdapter> = {}) {
  const adapter: IdentityAdapter = {
    entityType: "business",
    policy,
    identifierExists: vi.fn(async () => false),
    getExistingSimilar: vi.fn(async () => []),
    recordChange: vi.fn(async () => undefined),
    getHistory: vi.fn(async () => []),
    canChange: vi.fn(async () => ({ canChange: true })),
    resolveOldIdentifier: vi.fn(async () => null),
    ...overrides,
  };
  PublicIdentityService.registerAdapter(adapter);
  return adapter;
}

const generate = (name: string) =>
  PublicIdentityService.generateAvailableIdentifier({
    name,
    entityType: "business",
  });

describe("generateUniqueSlug (business, SSOT PublicIdentityService)", () => {
  beforeEach(() => registerAdapter());

  it("retorna a base normalizada quando livre", async () => {
    await expect(generate("Padaria Açaí do Zé")).resolves.toBe(
      "padaria-acai-do-ze",
    );
  });

  it("colisão: reconfirma candidatos mesmo se similares omitirem ocupados", async () => {
    const taken = new Set(["padaria-x", "padaria-x-1"]);
    registerAdapter({
      identifierExists: vi.fn(async (slug: string) => taken.has(slug)),
      getExistingSimilar: vi.fn(async () => []),
    });
    await expect(generate("Padaria X")).resolves.toBe("padaria-x-2");
  });

  it("reservado ganha sufixo, nunca o termo reservado", async () => {
    await expect(generate("Café")).resolves.toBe("cafe-empresa");
  });

  it("erro na checagem da base propaga (erro ≠ disponível)", async () => {
    registerAdapter({
      identifierExists: vi.fn(async () => {
        throw new Error("Infrastructure error checking identifier");
      }),
    });
    await expect(generate("Padaria X")).rejects.toThrow(/Infrastructure/);
  });

  it("erro ao buscar similares após colisão propaga (erro ≠ colisão resolvida)", async () => {
    registerAdapter({
      identifierExists: vi.fn(async () => true),
      getExistingSimilar: vi.fn(async () => {
        throw new Error("Infrastructure error getting similar identifiers");
      }),
    });
    await expect(generate("Padaria X")).rejects.toThrow(/Infrastructure/);
  });

  it("erro na checagem do candidato propaga, sem devolver candidato não confirmado", async () => {
    let calls = 0;
    registerAdapter({
      identifierExists: vi.fn(async () => {
        calls += 1;
        if (calls === 1) return true;
        throw new Error("Infrastructure error checking identifier");
      }),
    });
    await expect(generate("Padaria X")).rejects.toThrow(/Infrastructure/);
  });

  it("nome longo: trunca para o máximo da policy em vez de inviabilizar", async () => {
    const slug = await generate(
      "Restaurante Sabor da Terra Comida Caseira Nordestina da Família Silva",
    );
    expect(slug.length).toBeLessThanOrEqual(policy.maxLength);
    expect(policy.validate(slug).valid).toBe(true);
    expect(slug.endsWith("-")).toBe(false);
  });

  it("nome longo com colisão no truncado: sufixo cabe no máximo", async () => {
    const name =
      "Restaurante Sabor da Terra Comida Caseira Nordestina da Família Silva";
    const base = policy.normalize(name);
    const taken = new Set([base]);
    registerAdapter({
      identifierExists: vi.fn(async (slug: string) => taken.has(slug)),
      getExistingSimilar: vi.fn(async () => [base]),
    });
    const slug = await generate(name);
    expect(slug).not.toBe(base);
    expect(slug.length).toBeLessThanOrEqual(policy.maxLength);
    expect(policy.validate(slug).valid).toBe(true);
    expect(slug.endsWith("-1")).toBe(true);
  });

  it("nome curto demais segue fail-closed explícito (mínimo da policy)", async () => {
    await expect(generate("Aí")).rejects.toThrow(/Mínimo 3/);
  });
});

describe("checkAvailability: sugestão nunca é o próprio slug ocupado", () => {
  it("taken com similares omitindo o ocupado sugere alternativa real", async () => {
    const taken = new Set(["padaria-x"]);
    registerAdapter({
      identifierExists: vi.fn(async (slug: string) => taken.has(slug)),
      getExistingSimilar: vi.fn(async () => []),
    });
    const result = await PublicIdentityService.checkAvailability({
      identifier: "padaria-x",
      entityType: "business",
    });
    expect(result.status).toBe("taken");
    expect(result.suggestion).toBe("padaria-x-1");
  });

  it("paginação dos similares omitindo o candidato: sugestão é confirmada, nunca slug tomado", async () => {
    // getExistingSimilar é limitado (20) e sem ordem: pode omitir
    // padaria-x-1 mesmo ele existindo. Sugerir sem confirmar
    // entregaria um slug já tomado.
    const taken = new Set(["padaria-x", "padaria-x-1"]);
    registerAdapter({
      identifierExists: vi.fn(async (slug: string) => taken.has(slug)),
      getExistingSimilar: vi.fn(async () => ["padaria-x"]),
    });
    const result = await PublicIdentityService.checkAvailability({
      identifier: "padaria-x",
      entityType: "business",
    });
    expect(result.status).toBe("taken");
    expect(result.suggestion).toBe("padaria-x-2");
  });

  it("erro ao confirmar o candidato sugerido: sem sugestão (fail-closed)", async () => {
    let calls = 0;
    registerAdapter({
      identifierExists: vi.fn(async () => {
        calls += 1;
        if (calls === 1) return true;
        throw new Error("Infrastructure error checking identifier");
      }),
      getExistingSimilar: vi.fn(async () => []),
    });
    const result = await PublicIdentityService.checkAvailability({
      identifier: "padaria-x",
      entityType: "business",
    });
    expect(result.status).toBe("taken");
    expect(result.suggestion).toBeUndefined();
  });

  it("candidatos tomados além do limite de tentativas: sem sugestão, sem loop infinito", async () => {
    const taken = new Set(["padaria-x"]);
    for (let i = 1; i <= 30; i += 1) taken.add(`padaria-x-${i}`);
    const identifierExists = vi.fn(async (slug: string) => taken.has(slug));
    registerAdapter({
      identifierExists,
      getExistingSimilar: vi.fn(async () => []),
    });
    const result = await PublicIdentityService.checkAvailability({
      identifier: "padaria-x",
      entityType: "business",
    });
    expect(result.status).toBe("taken");
    expect(result.suggestion).toBeUndefined();
    // 1 checagem do identifier + tentativas limitadas de confirmação.
    expect(identifierExists.mock.calls.length).toBeLessThanOrEqual(21);
  });

  it("erro ao buscar similares não sugere o slug ocupado (sem sugestão)", async () => {
    registerAdapter({
      identifierExists: vi.fn(async () => true),
      getExistingSimilar: vi.fn(async () => {
        throw new Error("Infrastructure error getting similar identifiers");
      }),
    });
    const result = await PublicIdentityService.checkAvailability({
      identifier: "padaria-x",
      entityType: "business",
    });
    expect(result.status).toBe("taken");
    expect(result.suggestion).toBeUndefined();
  });
});
