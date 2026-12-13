import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToVaga,
} from "../vagas.mapper";
import {
  VAGA_BAIRRO_NOME_MAX_LENGTH,
  VAGA_CATEGORIA_MAX_LENGTH,
  VAGA_EMPRESA_NOME_MAX_LENGTH,
  VAGA_SUBCATEGORIA_MAX_LENGTH,
} from "../vagaQuantityExpiry";

/**
 * Onda 20 — textos de identidade/classificacao da vaga
 * (empresa_nome / categoria / subcategoria / bairro_nome) com trim e
 * teto nas 3 camadas.
 * O mapper unico copiava empresa_nome e categoria com String(...)
 * cru (numero virava "123", objeto "[object Object]") e
 * subcategoria/bairro_nome com so typeof string — sem trim (branco
 * virava texto) e sem teto (string gigante persistia por escrita
 * direta e renderizava inteira no card/detalhe). Create/update
 * gravavam crus (menos bairro_nome, que nao tem escritor no
 * servico) e o banco nao tinha CHECK nenhuma — as colunas nasceram
 * TEXT sem limite (categoria 20260416150000, bairro_nome
 * 20260416180000, empresa_nome/subcategoria 20260920004231).
 * Teto do proprio sistema, nenhum numero novo: o formulario de
 * publicacao limita o nome da empresa a 100 caracteres (InfoStep,
 * maxLength={100}); os rotulos curtos da mesma classe usam o mesmo
 * teto. Reuso dos puros da onda 18 (sanitize/assert de texto) —
 * sem regra duplicada. O conjunto fechado de categorias
 * (VAGA_CATEGORIAS) NAO e imposto: ha legado fora dele ("servicos"
 * nas fixtures/seeds) — fechar o conjunto e decisao de
 * produto/dados, registrada no relatorio.
 */

const base = {
  id: "v1",
  slug: "ajudante",
  titulo: "Ajudante",
  empresa_nome: "Oficina",
  owner_profile_id: "p1",
  location_id: "l1",
  categoria: "servicos",
  status: "published",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("vagaIdentityText onda20 — teto e o do proprio sistema", () => {
  it("100 bate com o maxLength do nome da empresa no formulario", () => {
    expect(VAGA_EMPRESA_NOME_MAX_LENGTH).toBe(100);
    expect(VAGA_CATEGORIA_MAX_LENGTH).toBe(100);
    expect(VAGA_SUBCATEGORIA_MAX_LENGTH).toBe(100);
    expect(VAGA_BAIRRO_NOME_MAX_LENGTH).toBe(100);
    const infoStep = readFileSync(
      "src/modules/classifieds/jobs/pages/steps/InfoStep.tsx",
      "utf8",
    );
    expect(infoStep).toContain("maxLength={100}");
    expect(infoStep).toContain("Nome da Empresa");
  });
});

describe("vagaIdentityText onda20 — leitura (mapper unico)", () => {
  it("empresa/categoria: trim e teto; tipo errado vira vazio, nunca String(...) cru", () => {
    const vaga = mapRowToVaga({
      ...base,
      empresa_nome: "  Oficina do Ze  ",
      categoria: "  servicos  ",
    });
    expect(vaga.empresaNome).toBe("Oficina do Ze");
    expect(vaga.categoria).toBe("servicos");
    expect(mapRowToVaga({ ...base, empresa_nome: 123 }).empresaNome).toBe("");
    expect(mapRowToVaga({ ...base, empresa_nome: { nome: "x" } }).empresaNome).toBe("");
    expect(mapRowToVaga({ ...base, empresa_nome: null, empresa: null }).empresaNome).toBe("");
    expect(mapRowToVaga({ ...base, categoria: 42 }).categoria).toBe("");
    expect(
      mapRowToVaga({ ...base, empresa_nome: "e".repeat(250) }).empresaNome,
    ).toHaveLength(VAGA_EMPRESA_NOME_MAX_LENGTH);
    expect(
      mapRowToVaga({ ...base, categoria: "c".repeat(250) }).categoria,
    ).toHaveLength(VAGA_CATEGORIA_MAX_LENGTH);
  });

  it("fallback legado empresa segue valendo, saneado", () => {
    const vaga = mapRowToVaga({ ...base, empresa_nome: undefined, empresa: "  Loja Legada " });
    expect(vaga.empresaNome).toBe("Loja Legada");
  });

  it("subcategoria/bairro_nome: trim, branco vira ausencia e teto corta", () => {
    const vaga = mapRowToVaga({
      ...base,
      subcategoria: "  eletrica  ",
      bairro_nome: "  Nordeste de Amaralina ",
    });
    expect(vaga.subcategoria).toBe("eletrica");
    expect(vaga.bairroNome).toBe("Nordeste de Amaralina");
    expect(mapRowToVaga({ ...base, subcategoria: "   " }).subcategoria).toBeUndefined();
    expect(mapRowToVaga({ ...base, bairro_nome: " " }).bairroNome).toBeUndefined();
    expect(mapRowToVaga({ ...base, subcategoria: 7 }).subcategoria).toBeUndefined();
    expect(mapRowToVaga({ ...base, bairro_nome: null }).bairroNome).toBeUndefined();
    expect(
      mapRowToVaga({ ...base, subcategoria: "s".repeat(250) }).subcategoria,
    ).toHaveLength(VAGA_SUBCATEGORIA_MAX_LENGTH);
    expect(
      mapRowToVaga({ ...base, bairro_nome: "b".repeat(250) }).bairroNome,
    ).toHaveLength(VAGA_BAIRRO_NOME_MAX_LENGTH);
  });

  it("categoria fora do conjunto fechado segue legivel (conjunto nao imposto)", () => {
    expect(mapRowToVaga({ ...base, categoria: "servicos" }).categoria).toBe("servicos");
    expect(mapRowToVaga({ ...base, categoria: "tecnologia" }).categoria).toBe("tecnologia");
  });
});

describe("vagaIdentityText onda20 — escrita (assertValidVagaWrite + servico)", () => {
  it("assertValidVagaWrite julga empresa/categoria/subcategoria", () => {
    expect(() =>
      assertValidVagaWrite({ empresaNome: "Oficina", categoria: "servicos", subcategoria: "eletrica" }),
    ).not.toThrow();
    expect(() => assertValidVagaWrite({ empresaNome: undefined, categoria: undefined })).not.toThrow();
    // Texto obrigatorio: null recusa (contrato da onda 18 — so
    // undefined, update parcial que nao toca o campo, segue valido).
    expect(() => assertValidVagaWrite({ empresaNome: null })).toThrow(/nome da empresa da vaga/);
    expect(() => assertValidVagaWrite({ categoria: null })).toThrow(/categoria da vaga/);
    expect(() => assertValidVagaWrite({ empresaNome: "   " })).toThrow(/nome da empresa da vaga/);
    expect(() => assertValidVagaWrite({ empresaNome: "e".repeat(101) })).toThrow(/nome da empresa da vaga/);
    expect(() => assertValidVagaWrite({ categoria: " " })).toThrow(/categoria da vaga/);
    expect(() => assertValidVagaWrite({ categoria: "c".repeat(101) })).toThrow(/categoria da vaga/);
    expect(() => assertValidVagaWrite({ subcategoria: "s".repeat(101) })).toThrow(/subcategoria da vaga/);
    expect(() => assertValidVagaWrite({ subcategoria: null })).not.toThrow();
  });

  it("create/update gravam empresa/categoria/subcategoria saneados", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain(
      "empresa_nome: sanitizeVagaRequiredText(vagaData.empresaNome, VAGA_EMPRESA_NOME_MAX_LENGTH)",
    );
    expect(service).toContain(
      "categoria: sanitizeVagaRequiredText(vagaData.categoria, VAGA_CATEGORIA_MAX_LENGTH)",
    );
    expect(service).toContain(
      "subcategoria: sanitizeVagaOptionalText(vagaData.subcategoria, VAGA_SUBCATEGORIA_MAX_LENGTH) ?? null",
    );
    expect(service).toContain(
      "dbRow.empresa_nome = sanitizeVagaRequiredText(updates.empresaNome, VAGA_EMPRESA_NOME_MAX_LENGTH)",
    );
    expect(service).toContain(
      "dbRow.categoria = sanitizeVagaRequiredText(updates.categoria, VAGA_CATEGORIA_MAX_LENGTH)",
    );
    expect(service).toContain(
      "dbRow.subcategoria = sanitizeVagaOptionalText(updates.subcategoria, VAGA_SUBCATEGORIA_MAX_LENGTH) ?? null",
    );
    expect(service).not.toContain("empresa_nome: vagaData.empresaNome,");
    expect(service).not.toContain("dbRow.categoria = updates.categoria;");
  });

  it("admin saneia o nome da empresa com o mesmo teto e mantem o fallback", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain(
      "sanitizeVagaRequiredText(row.empresa_nome ?? row.empresa, VAGA_EMPRESA_NOME_MAX_LENGTH)",
    );
    expect(admin).toContain('"Empresa nao informada"');
    expect(admin).not.toContain('empresa: row.empresa_nome ?? row.empresa ?? "Empresa nao informada",');
  });
});

describe("vagaIdentityText onda20 — ciclo de CHECK no banco", () => {
  const CONSTRAINTS = [
    "vagas_empresa_nome_length",
    "vagas_categoria_length",
    "vagas_subcategoria_length",
    "vagas_bairro_nome_length",
  ];

  it("migration NOT VALID cobre os 4 textos com o contrato do app", () => {
    const migration = readFileSync(
      "supabase/migrations/20261212623000_vagas_identity_text_checks.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(migration).toContain(c);
    }
    expect(migration).toContain("ALTER TABLE public.vagas");
    expect(migration).toContain("NOT VALID");
    expect(migration).toContain("char_length(empresa_nome) <= 100");
    expect(migration).toContain("categoria IS NULL OR char_length(categoria) <= 100");
    expect(migration).toContain("subcategoria IS NULL OR char_length(subcategoria) <= 100");
    expect(migration).toContain("bairro_nome IS NULL OR char_length(bairro_nome) <= 100");
  });

  it("auditoria somente-leitura usa a negacao exata das CHECKs", () => {
    const audit = readFileSync(
      "tools/supabase/audit-vagas-identity-text-constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(audit).toContain(c);
    }
    expect(audit).toContain("char_length(empresa_nome) > 100");
    expect(audit).toContain("categoria IS NOT NULL AND char_length(categoria) > 100");
    expect(audit).toContain("subcategoria IS NOT NULL AND char_length(subcategoria) > 100");
    expect(audit).toContain("bairro_nome IS NOT NULL AND char_length(bairro_nome) > 100");
    expect(audit).not.toMatch(/insert into|update public|delete from/i);
  });

  it("VALIDATE fail-closed cobre exatamente as CHECKs da onda 20", () => {
    const validate = readFileSync(
      "supabase/migrations/20261212624000_vagas_identity_text_validate_constraints.sql",
      "utf8",
    );
    for (const c of CONSTRAINTS) {
      expect(validate).toContain(c);
    }
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("VAGA_IDENTITY_TEXT_VALIDATE_BLOCKED: constraint ausente");
    expect(validate).toContain("VAGA_IDENTITY_TEXT_VALIDATE_BLOCKED: historico viola a constraint");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("20261212440000");
  });
});
