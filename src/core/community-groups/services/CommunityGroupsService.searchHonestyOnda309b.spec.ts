import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 309B busca — termo de busca de grupos honesto.
// getGroupsPage sanitizava cru e mandava null para a RPC quando o termo
// era impesquisavel ("%%%"): a RPC trata null como sem filtro e listava
// todos os grupos como se tivessem casado. E o termo ia sensivel a
// acento: "sao joao" nao achava o grupo "São João" (ILIKE do Postgres
// e sensivel a acento; os outros buckets ja usam a variante SSOT).

const rpcMock = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getRequiredActiveProfile: vi.fn() },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { CommunityGroupsService } from "./CommunityGroupsService";

const EMPTY_PAGE = {
  items: [],
  totalCount: 0,
  hasMore: false,
  nextOffset: null,
};

describe("CommunityGroupsService.getGroupsPage — busca honesta (309B)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: { items: [], total_count: 0, has_more: false, next_offset: null },
      error: null,
    });
  });

  it("termo impesquisavel falha fechado sem consultar a RPC", async () => {
    await expect(
      CommunityGroupsService.getGroupsPage({ search: "%%%" }),
    ).resolves.toEqual(EMPTY_PAGE);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("busca sem acento manda a variante insensivel a acento do SSOT", async () => {
    await CommunityGroupsService.getGroupsPage({ search: "sao joao" });

    expect(rpcMock).toHaveBeenCalledWith(
      "list_community_groups_page",
      expect.objectContaining({ p_search: "s__ j___" }),
    );
  });

  it("termo curto fica literal (guarda de precisao do SSOT)", async () => {
    await CommunityGroupsService.getGroupsPage({ search: "sao" });

    expect(rpcMock).toHaveBeenCalledWith(
      "list_community_groups_page",
      expect.objectContaining({ p_search: "sao" }),
    );
  });

  it("sem busca e so espacos seguem listagem sem filtro", async () => {
    await CommunityGroupsService.getGroupsPage({});
    await CommunityGroupsService.getGroupsPage({ search: "   " });

    expect(rpcMock).toHaveBeenCalledTimes(2);
    for (const call of rpcMock.mock.calls) {
      expect(call[1]).toEqual(expect.objectContaining({ p_search: null }));
    }
  });
});
