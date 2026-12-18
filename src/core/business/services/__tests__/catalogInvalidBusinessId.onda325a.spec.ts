import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: vi.fn(),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn() },
}));
vi.mock("@/core/contact", () => ({
  EntityContactService: {},
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import {
  BusinessInvalidIdError,
  BusinessNotFoundError,
  getBusinessById,
  getProducts,
  getProductsPage,
} from "../business.queries";

// Residual da 324A: ID malformado na URL do catálogo público lançava erro
// genérico, que a página (324A) classifica como falha de leitura com retry —
// retry nunca corrige uma URL malformada. Um UUID malformado prova que a
// empresa não existe: é "não encontrada", não falha transitória.
describe("onda325a — ID de empresa malformado é não-encontrado provado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getBusinessById rejeita ID malformado como BusinessInvalidIdError (subclasse de NotFound), sem tocar o banco", async () => {
    const error = await getBusinessById("nao-e-uuid").catch((e) => e);
    expect(error).toBeInstanceOf(BusinessInvalidIdError);
    // A página do catálogo (324A) só converte BusinessNotFoundError em
    // "Catálogo indisponível"; a subclasse entra nesse ramo sem retry inútil.
    expect(error).toBeInstanceOf(BusinessNotFoundError);
    expect(error.name).toBe("BusinessInvalidIdError");
    expect(error.message).toBe("ID de empresa inválido");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("leituras de produtos do catálogo classificam o mesmo ID malformado igual", async () => {
    await expect(getProducts("123")).rejects.toBeInstanceOf(
      BusinessInvalidIdError,
    );
    await expect(getProductsPage("123", 0, 20)).rejects.toBeInstanceOf(
      BusinessInvalidIdError,
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("UUID válido mas ausente continua NotFound puro (não vira inválido)", async () => {
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    mocks.from.mockReturnValue(query);

    const error = await getBusinessById(
      "00000000-0000-4000-8000-000000000001",
    ).catch((e) => e);
    expect(error).toBeInstanceOf(BusinessNotFoundError);
    expect(error).not.toBeInstanceOf(BusinessInvalidIdError);
  });
});
