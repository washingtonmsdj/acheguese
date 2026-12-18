import { describe, expect, it } from "vitest";
import {
  deriveIdentityDetailState,
  deriveIdentityStatsState,
  deriveIdentityTableState,
  identityCount,
  uniqueStrings,
} from "../AdminIdentidade.model";
import type { ProfileListItem, ProfileStats } from "../types";
import type { AdminProfileIdentityDetail } from "@/core/admin";

const stats = {
  totalProfiles: 3,
  publicProfiles: 2,
  privateProfiles: 1,
  publicWithoutUsername: 0,
  missingUsername: 1,
  multiProfileUsers: 0,
  withLinkedEntities: 1,
  withResidence: 1,
  withVerifiedResidence: 1,
  withScopedPreferences: 2,
  withNotificationScope: 1,
  withExternalReputation: 1,
  withMultiOriginReputation: 0,
} satisfies ProfileStats;

const profile = { id: "p1" } as ProfileListItem;
const detail = {
  profile: { id: "p1" },
} as unknown as AdminProfileIdentityDetail;

describe("AdminIdentidade.model (onda345a)", () => {
  it("contagem inválida não vira zero", () => {
    expect(identityCount(0)).toBe(0);
    expect(identityCount(-1)).toBeNull();
    expect(identityCount(1.5)).toBeNull();
    expect(identityCount(Number.NaN)).toBeNull();
    expect(identityCount(undefined)).toBeNull();
  });

  it("stats: erro de atualização preserva leitura; sem leitura não é zero", () => {
    expect(deriveIdentityStatsState(stats, false, true)).toEqual({
      kind: "ready",
      stats,
      stale: true,
    });
    expect(deriveIdentityStatsState(undefined, false, true).kind).toBe("error");
    expect(deriveIdentityStatsState(undefined, false, false).kind).toBe(
      "no-reading",
    );
    expect(deriveIdentityStatsState(undefined, true, false).kind).toBe("loading");
  });

  it("tabela: erro com fila confirmada mantém linhas (stale)", () => {
    const state = deriveIdentityTableState({
      profiles: [profile],
      loading: false,
      error: true,
      page: 1,
      totalPages: 1,
      totalItems: 1,
    });
    expect(state.kind).toBe("ready");
    if (state.kind === "ready") {
      expect(state.stale).toBe(true);
      expect(state.profiles).toHaveLength(1);
    }
  });

  it("tabela: sem leitura ≠ vazio; página vazia com total > 0 é out-of-range", () => {
    const base = { loading: false, error: false, page: 3 };
    expect(
      deriveIdentityTableState({
        ...base,
        profiles: undefined,
        totalPages: undefined,
        totalItems: undefined,
      }).kind,
    ).toBe("no-reading");
    expect(
      deriveIdentityTableState({
        ...base,
        profiles: [],
        totalPages: 1,
        totalItems: 5,
      }),
    ).toEqual({ kind: "out-of-range", totalItems: 5 });
    expect(
      deriveIdentityTableState({
        ...base,
        page: 1,
        profiles: [],
        totalPages: 1,
        totalItems: 0,
      }).kind,
    ).toBe("empty");
    // Total inválido não prova vazio.
    expect(
      deriveIdentityTableState({
        ...base,
        page: 1,
        profiles: [],
        totalPages: Number.NaN,
        totalItems: Number.NaN,
      }).kind,
    ).toBe("no-reading");
  });

  it("tabela: paginação inconsistente não é inventada", () => {
    const state = deriveIdentityTableState({
      profiles: [profile],
      loading: false,
      error: false,
      page: 9,
      totalPages: 2,
      totalItems: 1,
    });
    expect(state.kind).toBe("ready");
    if (state.kind === "ready") expect(state.pagination).toBeNull();
  });

  it("detalhe: identidade exata, not-found ≠ sem leitura, stale preserva", () => {
    expect(
      deriveIdentityDetailState({
        detail,
        profileId: "outro",
        loading: false,
        error: false,
      }).kind,
    ).toBe("mismatch");
    expect(
      deriveIdentityDetailState({
        detail,
        profileId: "p1",
        loading: false,
        error: true,
      }),
    ).toEqual({ kind: "ready", detail, stale: true });
    expect(
      deriveIdentityDetailState({
        detail: null,
        profileId: "p1",
        loading: false,
        error: false,
      }).kind,
    ).toBe("not-found");
    expect(
      deriveIdentityDetailState({
        detail: undefined,
        profileId: "p1",
        loading: false,
        error: false,
      }).kind,
    ).toBe("no-reading");
  });

  it("roles/issues duplicados ou vazios não se repetem", () => {
    expect(uniqueStrings(["admin", "admin", " ", "editor"])).toEqual([
      "admin",
      "editor",
    ]);
  });
});
