import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 18 (O17-D2): lookup acima do máximo da policy não pode truncar
 * silenciosamente na consulta — um identificador de max+1 casaria a
 * entidade dona do prefixo truncado. Adapter rejeita antes de
 * normalizar/consultar (fail-closed); geração de nome longo continua
 * na policy.normalize, que já entrega identificador dentro do máximo.
 */
const mocks = vi.hoisted(() => ({
  businessExists: vi.fn(async () => true),
  businessSimilar: vi.fn(async () => ["padaria-x"]),
  profileExists: vi.fn(async () => true),
  profileSimilar: vi.fn(async () => ["elena_x"]),
  professionalExists: vi.fn(async () => true),
  professionalSimilar: vi.fn(async () => ["dra-elena"]),
  supabaseFrom: vi.fn(),
  selectLooseRows: vi.fn(async () => ({ data: [], error: null })),
  insertLooseRow: vi.fn(async () => ({ error: null })),
}));

vi.mock("@/core/business", () => ({
  BusinessService: {
    checkSlugExists: mocks.businessExists,
    listCanonicalSlugsByPrefix: mocks.businessSimilar,
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  ProfileService: {
    checkUsernameExists: mocks.profileExists,
    getSimilarUsernames: mocks.profileSimilar,
  },
}));

vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    checkSlugExists: mocks.professionalExists,
    getSimilarSlugs: mocks.professionalSimilar,
  },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.supabaseFrom },
  insertLooseRow: mocks.insertLooseRow,
  selectLooseRows: mocks.selectLooseRows,
}));

import { BusinessIdentityAdapter } from "../BusinessIdentityAdapter";
import { ProfileIdentityAdapter } from "../ProfileIdentityAdapter";
import { ProfessionalIdentityAdapter } from "../ProfessionalIdentityAdapter";
import { CommunicationChannelIdentityAdapter } from "../CommunicationChannelIdentityAdapter";
import type { IdentityAdapter } from "../../domain/IdentityAdapter";

function communicationQuery() {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "neq", "ilike", "limit"]) {
    query[method] = vi.fn(() => query);
  }
  query.then = (
    onFulfilled: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) =>
    Promise.resolve({
      count: 1,
      data: [{ slug: "canal-x" }],
      error: null,
    }).then(onFulfilled, onRejected);
  return query;
}

const cases: Array<{
  name: string;
  adapter: () => IdentityAdapter;
  existsDownstream: () => Array<ReturnType<typeof vi.fn>>;
  similarDownstream: () => Array<ReturnType<typeof vi.fn>>;
}> = [
  {
    name: "business (max 60)",
    adapter: () => new BusinessIdentityAdapter(),
    existsDownstream: () => [mocks.businessExists],
    similarDownstream: () => [mocks.businessSimilar],
  },
  {
    name: "profile (max 30)",
    adapter: () => new ProfileIdentityAdapter(),
    existsDownstream: () => [mocks.profileExists],
    similarDownstream: () => [mocks.profileSimilar],
  },
  {
    name: "professional (max 100)",
    adapter: () => new ProfessionalIdentityAdapter(),
    existsDownstream: () => [mocks.professionalExists],
    similarDownstream: () => [mocks.professionalSimilar],
  },
  {
    name: "communication_channel (max 100)",
    adapter: () => new CommunicationChannelIdentityAdapter(),
    existsDownstream: () => [mocks.supabaseFrom],
    similarDownstream: () => [mocks.supabaseFrom],
  },
];

describe("adapters: lookup acima do máximo rejeita antes de normalizar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.businessExists.mockResolvedValue(true);
    mocks.businessSimilar.mockResolvedValue(["padaria-x"]);
    mocks.profileExists.mockResolvedValue(true);
    mocks.profileSimilar.mockResolvedValue(["elena_x"]);
    mocks.professionalExists.mockResolvedValue(true);
    mocks.professionalSimilar.mockResolvedValue(["dra-elena"]);
    mocks.selectLooseRows.mockResolvedValue({ data: [], error: null });
    mocks.supabaseFrom.mockImplementation(() => communicationQuery());
  });

  for (const { name, adapter, existsDownstream, similarDownstream } of cases) {
    it(`${name}: identifierExists(max+1) rejeita sem consultar`, async () => {
      const instance = adapter();
      const tooLong = "a".repeat(instance.policy.maxLength + 1);
      await expect(instance.identifierExists(tooLong)).rejects.toThrow(
        /máximo/i,
      );
      for (const fn of existsDownstream()) expect(fn).not.toHaveBeenCalled();
    });

    it(`${name}: getExistingSimilar(max+1) rejeita sem consultar`, async () => {
      const instance = adapter();
      const tooLong = "a".repeat(instance.policy.maxLength + 1);
      await expect(instance.getExistingSimilar(tooLong)).rejects.toThrow(
        /máximo/i,
      );
      for (const fn of similarDownstream()) expect(fn).not.toHaveBeenCalled();
    });

    it(`${name}: identifierExists(exatamente no máximo) consulta normal`, async () => {
      const instance = adapter();
      const atMax = "a".repeat(instance.policy.maxLength);
      await expect(instance.identifierExists(atMax)).resolves.toBe(true);
      for (const fn of existsDownstream()) expect(fn).toHaveBeenCalled();
    });
  }

  it("profile/professional: similares normalizam o prefixo como os demais adapters", async () => {
    await new ProfileIdentityAdapter().getExistingSimilar("Elena X");
    expect(mocks.profileSimilar).toHaveBeenCalledWith("elena_x", 20);

    await new ProfessionalIdentityAdapter().getExistingSimilar("Dra. Elena");
    expect(mocks.professionalSimilar).toHaveBeenCalledWith("dra-elena", 20);
  });

  it("communication: resolveOldIdentifier(max+1) é null sem consultar (não casa prefixo truncado)", async () => {
    const adapter = new CommunicationChannelIdentityAdapter();
    const tooLong = "a".repeat(adapter.policy.maxLength + 1);
    await expect(adapter.resolveOldIdentifier(tooLong)).resolves.toBeNull();
    expect(mocks.selectLooseRows).not.toHaveBeenCalled();
  });
});
