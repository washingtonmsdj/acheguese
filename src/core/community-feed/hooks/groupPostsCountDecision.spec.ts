import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const postCounts = read("src/shared/utils/postCounts.ts");
const groupService = read("src/core/social/services/GroupService.ts");
const useGrupos = read("src/core/community-groups/hooks/useGrupos.ts");
const gruposPage = read("src/core/community-groups/pages/GruposPage.tsx");
const infoPanel = read(
  "src/core/community-groups/pages/GrupoDetailInfoPanel.tsx",
);
const grupoCard = read("src/shared/components/grupos/GrupoCard.tsx");
const gruposList = read("src/shared/components/grupos/GruposList.tsx");
const groupsPageRpc = read(
  "supabase/migrations/20260713134000_harden_active_profile_and_group_discovery.sql",
);
const postsCreation = read(
  "supabase/migrations/20260418060000_create_community_domain.sql",
);

// Onda 10 — decisão do `posts_count` de grupo (candidato aberto desde a
// onda 8). A auditoria da linhagem provou que o campo não tem fonte
// possível: nenhuma migration cria a coluna em `groups`, `public.posts`
// não tem `group_id` (post é do feed territorial; o conteúdo de grupo é
// mensagem de chat em `group_messages_new`) e a RPC de lista de grupos
// não o devolve. O app exibia um 0 fantasma (estatística "posts" do
// topo, métrica "Posts" do detalhe). Decisão: campo aposentado no app.
// Diferente do `comments_count` da issue (onda 9), NÃO há migration de
// congelamento — não existe coluna pra congelar; migration referenciando
// `groups.posts_count` quebraria na linhagem.
describe("posts_count de grupo: decisão da fonte (onda 10)", () => {
  it(
    "premissa: nenhuma migration da linhagem menciona posts_count",
    () => {
      const files = readdirSync("supabase/migrations").filter((name) =>
        name.endsWith(".sql"),
      );
      expect(files.length).toBeGreaterThan(100);
      for (const file of files) {
        expect(
          readFileSync(`supabase/migrations/${file}`, "utf8"),
          file,
        ).not.toContain("posts_count");
      }
    },
    60_000,
  );

  it("premissa: posts não pertencem a grupo (sem group_id) e a RPC de lista não devolve posts_count", () => {
    const postsTable = postsCreation.slice(
      postsCreation.indexOf("CREATE TABLE IF NOT EXISTS posts"),
      postsCreation.indexOf("CREATE TABLE IF NOT EXISTS posts") + 2_000,
    );
    expect(postsTable).not.toContain("group_id");
    expect(groupsPageRpc).toContain("'members_count', page.members_count");
    expect(groupsPageRpc).not.toContain("posts_count");
    // O irmão tem mantenedor real: members_count nasce com trigger de
    // recálculo por count(*) — é por isso que ele fica e posts_count sai.
    expect(groupsPageRpc).toContain("private.sync_group_members_count()");
  });

  it("resolveGroupCounts não devolve mais posts_count", () => {
    const body = postCounts.slice(
      postCounts.indexOf("export function resolveGroupCounts"),
      postCounts.indexOf("export function resolvePostCounts"),
    );
    expect(body).not.toContain("posts_count: sanitizePostCount");
    expect(body).toContain("members_count: sanitizePostCount");
  });

  it("tipos de grupo não carregam mais o campo", () => {
    expect(groupService).not.toContain("posts_count: number;");
    expect(useGrupos).not.toContain("posts_count?: number;");
    expect(grupoCard).not.toContain("posts_count: number;");
    expect(gruposList).not.toContain("posts_count: number;");
    expect(infoPanel).not.toContain("posts_count?: number | null;");
  });

  it("nenhuma tela exibe o 0 fantasma", () => {
    expect(gruposPage).not.toContain("posts_count");
    expect(gruposPage).not.toContain('label: "posts"');
    expect(infoPanel).not.toContain("posts_count");
    expect(infoPanel).not.toContain('label="Posts"');
    expect(grupoCard).not.toContain("postsCount");
  });

  it("GroupService descarta posts_count se uma RPC fora da linhagem o devolver", () => {
    // Onda 11: a destructure ganhou o `profile` na mesma fronteira
    // (normalização profile -> creator); a garantia é a mesma.
    expect(groupService).toContain("posts_count: _retiredPostsCount,");
    expect(groupService).toContain("...groupWithoutPostsCount");
    expect(groupService).toContain("...resolveGroupCounts(group)");
  });
});
