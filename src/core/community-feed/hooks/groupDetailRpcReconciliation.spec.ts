import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const groupService = read("src/core/social/services/GroupService.ts");
const rpcMigration = read(
  "supabase/migrations/20261212652000_create_get_community_group_by_id_rpc.sql",
);
const listRpc = read(
  "supabase/migrations/20260713134000_harden_active_profile_and_group_discovery.sql",
);

// Onda 11 — reconciliação app x banco da RPC de detalhe de grupo.
// O app chamava public.get_community_group_by_id (GroupService.getGroupById
// -> useGroupDetail -> GrupoDetailPage), mas a função não existia em
// nenhuma migration: a chamada falhava no banco real, o serviço devolvia
// null e a página mostrava "Grupo não encontrado" para todo grupo.
// Decisão: criar a RPC na linhagem com o mesmo contrato da RPC de lista
// (20260713134000) e normalizar a resposta no app.
describe("get_community_group_by_id: reconciliação app x banco (onda 11)", () => {
  it(
    "premissa: a RPC é definida exatamente uma vez na linhagem, nesta migration",
    () => {
      const files = readdirSync("supabase/migrations").filter((name) =>
        name.endsWith(".sql"),
      );
      expect(files.length).toBeGreaterThan(100);
      const definers = files.filter((file) =>
        readFileSync(`supabase/migrations/${file}`, "utf8").includes(
          "FUNCTION public.get_community_group_by_id",
        ),
      );
      expect(definers).toEqual([
        "20261212652000_create_get_community_group_by_id_rpc.sql",
      ]);
    },
    60_000,
  );

  it("a RPC nasce fail-closed: SECURITY INVOKER, só grupo ativo, id nulo devolve null", () => {
    expect(rpcMigration).toContain("SECURITY INVOKER");
    expect(rpcMigration).toContain(
      "AND community_group.status::TEXT = 'active'",
    );
    expect(rpcMigration).toContain("IF p_group_id IS NULL THEN");
    expect(rpcMigration).toContain("RETURNS JSONB");
    expect(rpcMigration).not.toContain("SECURITY DEFINER");
  });

  it("a RPC tem ACL no padrão da lista: revoke de PUBLIC e grant a anon/authenticated", () => {
    expect(rpcMigration).toContain(
      "REVOKE ALL ON FUNCTION public.get_community_group_by_id(UUID) FROM PUBLIC;",
    );
    expect(rpcMigration).toContain(
      "GRANT EXECUTE ON FUNCTION public.get_community_group_by_id(UUID)",
    );
    expect(rpcMigration).toContain("TO anon, authenticated;");
  });

  it("o contrato JSON da RPC cobre as chaves do contrato da lista e não devolve posts_count", () => {
    for (const key of [
      "'id'",
      "'name'",
      "'description'",
      "'category'",
      "'members_count'",
      "'created_at'",
      "'created_by'",
      "'avatar_url'",
      "'is_private'",
      "'location_id'",
      "'visibility'",
      "'join_policy'",
      "'posting_policy'",
      "'member_visibility'",
      "'media_policy'",
      "'rules'",
      "'capabilities'",
      "'type'",
      "'status'",
      "'tags'",
      "'slug'",
      "'updated_at'",
      "'profile'",
    ]) {
      expect(rpcMigration, key).toContain(`${key},`);
      expect(listRpc, key).toContain(`${key},`);
    }
    // Onda 10: posts_count aposentado — a RPC nova não o ressuscita.
    expect(rpcMigration).not.toContain("posts_count");
  });

  it("o app chama a RPC pelo nome e normaliza profile -> creator na fronteira", () => {
    expect(groupService).toContain('rpc("get_community_group_by_id"');
    expect(groupService).toContain("creator: group.creator ?? profile ?? null");
    expect(groupService).toContain("...resolveGroupCounts(group)");
  });

  it("campos sem coluna na linhagem nascem null declarados, nunca de coluna inventada", () => {
    expect(groupService).toContain("cover_url: group.cover_url ?? null");
    expect(groupService).toContain("city: group.city ?? null");
    expect(groupService).toContain("neighborhood: group.neighborhood ?? null");
    expect(rpcMigration).not.toContain("cover_url");
  });
});
