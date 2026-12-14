import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("G6 public Education directory truthfulness", () => {
  it("does not convert publication or missing data into verification/facts", () => {
    const detail = read(
      "src/modules/business/education/pages/EducationDetailPage.tsx",
    );
    const sidebar = read(
      "src/modules/business/education/pages/EducationDetailSidebar.tsx",
    );
    const presentation = read(
      "src/modules/business/education/pages/EducationDetailPresentationData.ts",
    );

    expect(detail).not.toContain("profile.status === 'published'");
    expect(detail).toContain("Cadastro público");
    expect(detail).toContain("schoolManagementLabel");
    expect(detail).toContain("profile?.enrollment_open === true");
    expect(detail).toContain("Infraestrutura ainda não confirmada por fonte confiável");
    expect(detail).toContain("Modalidades ainda não informadas por fonte confiável");

    // Renomeado: o gate atual é o perfil de diretório ainda sem dono (is_claimable).
    expect(sidebar).toContain("const isUnclaimedDirectoryProfile = profile.is_claimable;")
    expect(sidebar).toContain("não coleta dados de responsável ou aluno");
    expect(presentation).not.toContain("oferecemos periodo de adaptacao");
    expect(presentation).not.toContain("oferecemos período de adaptação");
    // Acentuação corrigida na copy; o contrato (ausência != fato) é o mesmo.
    expect(presentation).toContain(
      "A ausência de um item significa apenas que ele ainda não foi confirmado",
    );
  });

  it("keeps browser Education reads on the sanitized public read model", () => {
    const queries = read("src/core/education/services/education.queries.ts");
    const publicReadModelCalls =
      queries.match(/\.from\('public_business_search'\)/g) ?? [];

    // Lista/distritos públicos migraram para RPCs server-side sanitizadas;
    // resta 1 leitura direta do read model (resolução de rota pública).
    expect(publicReadModelCalls).toHaveLength(1);
    expect(queries).toContain("'list_public_education_profiles'");
    expect(queries).toContain("'list_public_education_districts'");
    expect(queries).not.toContain(".from('business_data')");
  });

  it("preserves unknown seed fields and supports parking without fabricating it", () => {
    const unknownRepair = read(
      "supabase/migrations/20260906075625_repair_public_education_unknown_semantics_g6.sql",
    );
    const parkingMigration = read(
      "supabase/migrations/20260906080244_expand_education_parking_facilities_g6.sql",
    );
    const contracts = read("src/core/education/contracts.ts");
    // O filtro de infraestrutura (incl. parking) migrou de explorerFilters.ts
    // para os controles do explorer; explorerFilters só guarda o estado.
    const filters = read(
      "src/modules/business/education/pages/explorerFilterControls.tsx",
    );
    const filterState = read(
      "src/modules/business/education/pages/explorerFilters.ts",
    );

    expect(unknownRepair).toContain("source_backed_partial");
    expect(unknownRepair).toContain("'infrastructure_evidence_status', 'unknown'");
    expect(unknownRepair).toContain(
      "enrollment_open = CASE WHEN ep.enrollment_open = false THEN NULL",
    );

    expect(parkingMigration).toContain("'parking'");
    expect(parkingMigration).toContain("'accessible_parking'");
    expect(contracts).toContain("| 'parking'");
    expect(contracts).toContain("| 'accessible_parking'");
    expect(filters).toContain("{ key: 'parking', label: 'Estacionamento' }");
    expect(filters).toContain("filters.infrastructure.includes(infrastructure.key)");
    expect(filterState).toContain("infrastructure: string[];");
  });
});
