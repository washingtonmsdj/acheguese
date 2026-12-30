import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("G6 retired profile favorites", () => {
  it("keeps both obsolete profile-favorite aggregates retired", () => {
    const migration = read(
      "supabase/migrations/20260906094125_drop_retired_business_and_profile_favorites_g6.sql",
    );
    const generated = read("src/integrations/supabase/types.generated.ts");

    expect(migration).toContain("DROP TABLE public.profile_favorites RESTRICT");
    expect(migration).toContain(
      "DROP TABLE public.profile_favorites_new RESTRICT",
    );
    expect(generated).not.toContain("profile_favorites_new: {");
    expect(generated).not.toContain("profile_favorites: {");
  });

  it("does not query, mutate or advertise the dropped aggregate in active source", () => {
    const queries = read("src/core/favorites/services/favorites.queries.ts");
    const mutations = read("src/core/favorites/services/favorites.mutations.ts");
    const profileExternal = read(
      "src/core/profiles/services/profile.external-data.queries.ts",
    );
    const profileService = read(
      "src/core/profiles/services/ProfileService.ts",
    );
    const adminSsot = read("src/modules/admin/pages/AdminSSOT.tsx");

    for (const source of [
      queries,
      mutations,
      profileExternal,
      profileService,
      adminSsot,
    ]) {
      expect(source).not.toContain("profile_favorites_new");
    }

    expect(queries).toContain("BusinessFavoriteStore");
    expect(mutations).toContain("BusinessFavoriteStore");
    expect(adminSsot).toContain("user_favorite_businesses");
  });

  it("does not recreate retired profile favorite counters or their zero adapter", () => {
    const queries = read("src/core/favorites/services/favorites.queries.ts");
    // O barrel services/index.ts foi aposentado (onda 336B): o owner
    // src/core/favorites/index.ts exporta direto das folhas
    // favorites.queries/favorites.mutations/BusinessFavoriteStore, sem
    // passar pelo barrel que o gate de taxonomia proibe importar.
    const favoritesIndex = read("src/core/favorites/index.ts");
    const profileTypes = read("src/core/profiles/services/ProfileOperationTypes.ts");
    const workspaceTypes = read("src/core/profiles/services/types.ts");
    const workspace = read("src/core/profiles/services/profile.workspace.aggregate.ts");

    expect(queries).not.toContain("getFavoriteStats");
    expect(
      existsSync(resolve(ROOT, "src/core/favorites/services/index.ts")),
    ).toBe(false);
    expect(favoritesIndex).not.toContain("getFavoriteStats");
    expect(favoritesIndex).not.toContain("FavoriteStats");
    expect(favoritesIndex).not.toContain('from "./services"');
    expect(profileTypes).not.toMatch(/\bfavorites:\s*number/);
    expect(workspaceTypes).not.toContain("favoritesGiven");
    expect(workspaceTypes).not.toContain("favoritesReceived");
    expect(workspace).not.toContain("getFavoriteStats");
    expect(workspace).not.toContain("favoritesGiven");
    expect(workspace).not.toContain("favoritesReceived");
  });
});
