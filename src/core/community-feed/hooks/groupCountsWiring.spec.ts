import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const groupsService = read(
  "src/core/community-groups/services/CommunityGroupsService.ts",
);
const surface = read(
  "src/core/community-feed/components/CommunityOverviewSurface.tsx",
);
const favorites = read("src/core/community-groups/hooks/useFavoriteGroups.ts");
const gruposPage = read("src/core/community-groups/pages/GruposPage.tsx");
const infoPanel = read(
  "src/core/community-groups/pages/GrupoDetailInfoPanel.tsx",
);
const grupoCard = read("src/shared/components/grupos/GrupoCard.tsx");
const groupService = read("src/core/social/services/GroupService.ts");
const validateMigration = read(
  "supabase/migrations/20261212651000_community_issue_counters_validate.sql",
);

describe("contadores de grupo: fiação das barreiras (onda 8)", () => {
  it("CommunityGroupsService saneia members_count na normalização (sem guarda só-finito)", () => {
    expect(groupsService).toContain(
      "members_count: sanitizePostCount(group.members_count)",
    );
    expect(groupsService).not.toContain(
      'typeof group.members_count === "number" && Number.isFinite(group.members_count)',
    );
  });

  it("totalCount da página não deixa NaN passar (Math.max(0, NaN) era NaN)", () => {
    expect(groupsService).toContain(
      "const totalCount = sanitizePostCount(Number(response.total_count ?? 0));",
    );
    expect(groupsService).not.toContain(
      "Math.max(0, Number(response.total_count ?? 0))",
    );
  });

  it("getGroupById e createGroup do serviço de grupos passam pela normalização", () => {
    expect(groupsService).toContain("return data ? normalizeGroup(data) : null;");
  });

  it("superfície pública saneia members_count nos 3 formatos (número, string, count agregado)", () => {
    expect(surface).toContain(
      "return sanitizePostCount(Number(group.members_count));",
    );
    expect(surface).toContain(
      "return sanitizePostCount(group.members_count[0].count);",
    );
    expect(surface).toContain("return sanitizePostCount(group.members_count);");
    expect(surface).not.toContain("return group.members_count;");
  });

  it("favoritos não usa || 0 (negativo passava)", () => {
    expect(favorites).toContain(
      "members: String(sanitizePostCount(group.members_count)),",
    );
    expect(favorites).not.toContain("group.members_count || 0");
  });

  it("GruposPage saneia o mapa da lista (sem ?? 0 cru)", () => {
    expect(gruposPage).toContain(
      "members_count: sanitizePostCount(group.members_count),",
    );
    expect(gruposPage).not.toContain("group.posts_count ?? 0");
  });

  it("GrupoCard exibe o contador saneado, não o cru do grupo", () => {
    expect(grupoCard).toContain(
      "const membersCount = sanitizePostCount(group.members_count);",
    );
    expect(grupoCard).not.toContain("{group.members_count}");
  });

  it("GroupService (RPC de detalhe) saneia o contador na fronteira", () => {
    expect(groupService).toContain("...resolveGroupCounts(group)");
  });

  it("VALIDATE fecha o ciclo das 3 CHECKs da onda 6 nomeando bloqueio", () => {
    for (const name of [
      "community_issues_support_count_non_negative",
      "community_issues_comments_count_non_negative",
      "community_issues_report_count_non_negative",
    ]) {
      expect(validateMigration).toContain(name);
    }
    expect(validateMigration).toContain("VALIDATE CONSTRAINT");
    expect(validateMigration).toContain("COMMUNITY_VALIDATE_BLOCKED");
  });
});
