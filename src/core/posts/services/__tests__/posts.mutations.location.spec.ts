import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Validacao territorial do createPost delega `locations` ao owner
 * core/location (SSOT): findById sem leitura direta da tabela; ausente
 * ou identidade divergente = INVALID_LOCATION, tipo/status fora da
 * policy mantem os codigos existentes, e erro de leitura do owner
 * lanca (UNKNOWN_ERROR) em vez de mascarar como localizacao invalida.
 */
const repo = { findById: vi.fn() };
const supabaseFrom = vi.fn();
const insertCalls: unknown[] = [];

function postsBuilder() {
  const chain: Record<string, unknown> = {};
  chain.insert = (values: unknown) => {
    insertCalls.push(values);
    return chain;
  };
  chain.select = () => chain;
  chain.single = () =>
    Promise.resolve({
      data: { id: "post-1", location_id: LOCATION_ID },
      error: null,
    });
  return chain;
}

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getRequiredActiveProfile: vi.fn() },
}));
vi.mock("../posts.queries", () => ({}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { LocationType } from "@/shared/types/enums";
import { createPost } from "../posts.mutations";

const AUTHOR_ID = "11111111-1111-4111-8111-111111111111";
const LOCATION_ID = "22222222-2222-4222-8222-222222222222";

const payload = {
  author_profile_id: AUTHOR_ID,
  type: "discussao" as const,
  content: "Conteudo comunitario valido",
  location_id: LOCATION_ID,
};

const location = (overrides: Record<string, unknown> = {}) => ({
  id: LOCATION_ID,
  type: "district",
  status: "active",
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  insertCalls.length = 0;
  supabaseFrom.mockImplementation(() => postsBuilder());
});

describe("createPost delega locations ao owner (SSOT)", () => {
  it("territorio valido insere em posts sem ler locations direto", async () => {
    repo.findById.mockResolvedValue(location());

    const post = await createPost(payload);

    expect(post).toMatchObject({ id: "post-1" });
    expect(repo.findById).toHaveBeenCalledWith(LOCATION_ID);
    expect(supabaseFrom).toHaveBeenCalledWith("posts");
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]).toMatchObject({ location_id: LOCATION_ID });
  });

  it("territorio ausente e INVALID_LOCATION, sem insert", async () => {
    repo.findById.mockResolvedValue(null);

    await expect(createPost(payload)).rejects.toMatchObject({
      code: "INVALID_LOCATION",
    });
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("identidade divergente do owner e INVALID_LOCATION (fail-closed)", async () => {
    repo.findById.mockResolvedValue(
      location({ id: "33333333-3333-4333-8333-333333333333" }),
    );

    await expect(createPost(payload)).rejects.toMatchObject({
      code: "INVALID_LOCATION",
    });
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("tipo fora da policy mantem INVALID_LOCATION_TYPE, sem insert", async () => {
    repo.findById.mockResolvedValue(location({ type: "state" }));

    await expect(createPost(payload)).rejects.toMatchObject({
      code: "INVALID_LOCATION_TYPE",
    });
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("policy customizada segue valendo sobre a leitura do owner", async () => {
    repo.findById.mockResolvedValue(location({ type: "state" }));

    await expect(
      createPost(payload, {
        allowedLocationTypes: [LocationType.CITY],
        invalidLocationTypeCode: "CUSTOM_TERRITORY_CODE",
      }),
    ).rejects.toMatchObject({ code: "CUSTOM_TERRITORY_CODE" });
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("territorio inativo mantem INACTIVE_LOCATION, sem insert", async () => {
    repo.findById.mockResolvedValue(location({ status: "inactive" }));

    await expect(createPost(payload)).rejects.toMatchObject({
      code: "INACTIVE_LOCATION",
    });
    expect(supabaseFrom).not.toHaveBeenCalled();
  });

  it("erro de leitura do owner lanca UNKNOWN_ERROR, nao INVALID_LOCATION", async () => {
    repo.findById.mockRejectedValue(new Error("57014"));

    await expect(createPost(payload)).rejects.toMatchObject({
      code: "UNKNOWN_ERROR",
    });
    expect(supabaseFrom).not.toHaveBeenCalled();
  });
});
