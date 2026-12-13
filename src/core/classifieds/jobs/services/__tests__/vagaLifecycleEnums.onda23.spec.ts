import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaWrite,
  mapRowToVaga,
} from "../vagas.mapper";
import {
  assertValidVagaApplicationChannel,
  assertValidVagaHighlightType,
  assertValidVagaStatus,
  assertValidVagaUrgencia,
  normalizeVagaApplicationChannel,
  normalizeVagaHighlightType,
  normalizeVagaStatus,
  normalizeVagaUrgencia,
  VAGA_APPLICATION_CHANNEL_CANONICAL,
  VAGA_HIGHLIGHT_TYPE_CANONICAL,
  VAGA_STATUS_CANONICAL,
  VAGA_URGENCIA_CANONICAL,
} from "../vagaEnums";
import {
  APPLICATION_CHANNEL_LABELS,
  HIGHLIGHT_TYPE_LABELS,
  URGENCIA_LABELS,
  VAGA_STATUS_LABELS,
} from "../../types/vagas.types";

/**
 * Onda 23 — enums de ciclo de vida/destaque/canal (status,
 * urgencia, highlight_type, application_channel) canonizados
 * nas 3 camadas.
 * As colunas sao ENUM do Postgres: vaga_status vigente de
 * 20260920004231, vaga_application_channel e vaga_highlight_type
 * vigentes do G5 20260830131902, vaga_urgencia de 20260416110000
 * com 'extrema' adicionada em 20260417100000. O banco ja recusa
 * escrita direta fora do ENUM — por isso NAO ha migration nova:
 * o buraco era o app.
 * - Diferente de contrato/modalidade/nivel (onda 22), estes
 *   quatro NAO tem forma legada/de exibicao na uniao de tipos
 *   nem nos rotulos — o normalizador e a identidade no conjunto.
 * - Mas assertValidVagaWrite nem conhecia os quatro campos e
 *   create/update do VagasService gravavam o valor cru do
 *   chamador: fora do conjunto (ex.: status legado 'ativa' de
 *   chamador antigo), o ENUM recusava com erro cru do banco.
 * - Os conjuntos viviam em TRES copias: mapper publico (enumOr
 *   local), admin (normalizadores proprios) e nenhuma na
 *   escrita. Agora a implementacao e unica (vagaEnums), com os
 *   mesmos fallbacks de leitura de sempre: status desconhecido
 *   NUNCA vira 'published' (cai pra 'draft'), canal desconhecido
 *   vira 'internal', urgencia 'normal', destaque 'none'.
 * - O updateStatus do admin tambem ganhou o portao: status fora
 *   do conjunto vira false logado, nunca erro cru do banco.
 */

const base = {
  id: "v1",
  slug: "ajudante-de-pedreiro-oficina-do-ze-m3k9x2ab",
  titulo: "Ajudante",
  empresa_nome: "Oficina",
  owner_profile_id: "p1",
  location_id: "l1",
  categoria: "servicos",
  status: "published",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

function enumLabelsFromMigrationFile(
  file: string,
  typeName: string,
): string[] {
  const migration = readFileSync(`supabase/migrations/${file}`, "utf8");
  const match = migration.match(
    new RegExp(`CREATE TYPE public\\.${typeName} AS ENUM \\(([\\s\\S]*?)\\);`),
  );
  if (!match) throw new Error(`ENUM ${typeName} nao encontrado em ${file}`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

describe("vagaEnums onda23 — conjuntos canonicos sao os do ENUM vigente", () => {
  it("status bate com a migration 20260920004231", () => {
    expect([...VAGA_STATUS_CANONICAL]).toEqual(
      enumLabelsFromMigrationFile(
        "20260920004231_reconcile_vagas_runtime_mvp.sql",
        "vaga_status",
      ),
    );
  });

  it("canal e destaque batem com o G5 20260830131902", () => {
    expect([...VAGA_APPLICATION_CHANNEL_CANONICAL]).toEqual(
      enumLabelsFromMigrationFile(
        "20260830131902_repair_malformed_vaga_enums_g5.sql",
        "vaga_application_channel",
      ),
    );
    expect([...VAGA_HIGHLIGHT_TYPE_CANONICAL]).toEqual(
      enumLabelsFromMigrationFile(
        "20260830131902_repair_malformed_vaga_enums_g5.sql",
        "vaga_highlight_type",
      ),
    );
  });

  it("urgencia = criacao de 20260416110000 + 'extrema' de 20260417100000", () => {
    const created = readFileSync(
      "supabase/migrations/20260416110000_create_vagas.sql",
      "utf8",
    );
    const match = created.match(/CREATE TYPE vaga_urgencia AS ENUM \(([^)]*)\)/);
    if (!match) throw new Error("ENUM vaga_urgencia nao encontrado na criacao");
    const initial = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const fix = readFileSync(
      "supabase/migrations/20260417100000_fix_vagas_urgencia_highlight.sql",
      "utf8",
    );
    expect(fix).toContain("ALTER TYPE vaga_urgencia ADD VALUE IF NOT EXISTS 'extrema'");
    expect([...VAGA_URGENCIA_CANONICAL]).toEqual([...initial, "extrema"]);
  });

  it("todo canonico tem rotulo de exibicao no sistema", () => {
    expect(Object.keys(VAGA_STATUS_LABELS).sort()).toEqual(
      [...VAGA_STATUS_CANONICAL].sort(),
    );
    expect(Object.keys(URGENCIA_LABELS).sort()).toEqual(
      [...VAGA_URGENCIA_CANONICAL].sort(),
    );
    expect(Object.keys(APPLICATION_CHANNEL_LABELS).sort()).toEqual(
      [...VAGA_APPLICATION_CHANNEL_CANONICAL].sort(),
    );
    expect(Object.keys(HIGHLIGHT_TYPE_LABELS).sort()).toEqual(
      [...VAGA_HIGHLIGHT_TYPE_CANONICAL].sort(),
    );
  });
});

describe("vagaEnums onda23 — normalizadores (sem alias: identidade ou null)", () => {
  it("canonico passa identico", () => {
    for (const value of VAGA_STATUS_CANONICAL) {
      expect(normalizeVagaStatus(value)).toBe(value);
    }
    for (const value of VAGA_URGENCIA_CANONICAL) {
      expect(normalizeVagaUrgencia(value)).toBe(value);
    }
    for (const value of VAGA_HIGHLIGHT_TYPE_CANONICAL) {
      expect(normalizeVagaHighlightType(value)).toBe(value);
    }
    for (const value of VAGA_APPLICATION_CHANNEL_CANONICAL) {
      expect(normalizeVagaApplicationChannel(value)).toBe(value);
    }
  });

  it("status legado pre-reconcile NAO canoniza (banco tambem nao aceita)", () => {
    expect(normalizeVagaStatus("ativa")).toBeNull();
    expect(normalizeVagaStatus("pausada")).toBeNull();
    expect(normalizeVagaStatus("encerrada")).toBeNull();
    expect(normalizeVagaStatus("preenchida")).toBeNull();
  });

  it("variante de caixa/desconhecido/vazio/nao-string vira null", () => {
    expect(normalizeVagaStatus("Published")).toBeNull();
    expect(normalizeVagaStatus("")).toBeNull();
    expect(normalizeVagaStatus(null)).toBeNull();
    expect(normalizeVagaStatus(undefined)).toBeNull();
    expect(normalizeVagaStatus(42)).toBeNull();
    expect(normalizeVagaUrgencia("URGENTE")).toBeNull();
    expect(normalizeVagaUrgencia("altissima")).toBeNull();
    expect(normalizeVagaHighlightType("banner")).toBeNull();
    expect(normalizeVagaApplicationChannel("sms")).toBeNull();
    expect(normalizeVagaApplicationChannel("")).toBeNull();
  });
});

describe("vagaEnums onda23 — leitura com fallback unico", () => {
  it("mapper publico devolve o canonico", () => {
    const vaga = mapRowToVaga({
      ...base,
      status: "pending_review",
      urgencia: "extrema",
      highlight_type: "sponsored",
      application_channel: "whatsapp",
    });
    expect(vaga.status).toBe("pending_review");
    expect(vaga.urgencia).toBe("extrema");
    expect(vaga.highlightType).toBe("sponsored");
    expect(vaga.applicationChannel).toBe("whatsapp");
  });

  it("desconhecido cai no fallback seguro — status NUNCA vira published", () => {
    const vaga = mapRowToVaga({
      ...base,
      status: "ativa",
      urgencia: "altissima",
      highlight_type: "banner",
      application_channel: "sms",
    });
    expect(vaga.status).toBe("draft");
    expect(vaga.urgencia).toBe("normal");
    expect(vaga.highlightType).toBe("none");
    expect(vaga.applicationChannel).toBe("internal");
  });

  it("admin usa os mesmos normalizadores (sem conjuntos proprios)", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain("normalizeVagaStatus");
    expect(admin).toContain("normalizeVagaUrgencia");
    expect(admin).toContain("normalizeVagaHighlightType");
    expect(admin).not.toContain("const VAGA_STATUSES");
    expect(admin).not.toContain("const VAGA_URGENCIAS");
    expect(admin).not.toContain("const VAGA_HIGHLIGHT_TYPES");
  });
});

describe("vagaEnums onda23 — escrita julga antes de gravar", () => {
  it("assertValidVagaWrite aceita canonico, recusa fora do conjunto em PT", () => {
    expect(() =>
      assertValidVagaWrite({
        status: "pending_review",
        urgencia: "extrema",
        highlightType: "featured",
        applicationChannel: "external_url",
      }),
    ).not.toThrow();
    expect(() => assertValidVagaWrite({ status: "ativa" })).toThrow(/status/);
    expect(() => assertValidVagaWrite({ urgencia: "altissima" })).toThrow(/urgencia/);
    expect(() => assertValidVagaWrite({ highlightType: "banner" })).toThrow(/destaque/);
    expect(() => assertValidVagaWrite({ applicationChannel: "sms" })).toThrow(
      /canal de candidatura/,
    );
    expect(() => assertValidVagaWrite({})).not.toThrow();
    expect(() =>
      assertValidVagaWrite({
        status: null,
        urgencia: null,
        highlightType: null,
        applicationChannel: null,
      }),
    ).not.toThrow();
  });

  it("asserts individuais seguem o mesmo contrato", () => {
    expect(() => assertValidVagaStatus("published")).not.toThrow();
    expect(() => assertValidVagaStatus("ativa")).toThrow();
    expect(() => assertValidVagaStatus(undefined)).not.toThrow();
    expect(() => assertValidVagaUrgencia("urgente")).not.toThrow();
    expect(() => assertValidVagaUrgencia("URGENTE")).toThrow();
    expect(() => assertValidVagaHighlightType(null)).not.toThrow();
    expect(() => assertValidVagaApplicationChannel("sms")).toThrow();
  });

  it("create e update do servico gravam normalizeVaga* (fiacao travada)", () => {
    const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");
    expect(service).toContain("normalizeVagaStatus(vagaData.status)");
    expect(service).toContain("normalizeVagaUrgencia(vagaData.urgencia)");
    expect(service).toContain("normalizeVagaHighlightType(vagaData.highlightType)");
    expect(service).toContain("normalizeVagaApplicationChannel(vagaData.applicationChannel)");
    expect(service).toContain("normalizeVagaStatus(updates.status)");
    expect(service).toContain("normalizeVagaUrgencia(updates.urgencia)");
    expect(service).toContain("normalizeVagaHighlightType(updates.highlightType)");
    expect(service).toContain("normalizeVagaApplicationChannel(updates.applicationChannel)");
    expect(service).not.toContain("status: vagaData.status,");
    expect(service).not.toContain("urgencia: vagaData.urgencia,");
    expect(service).not.toContain("highlight_type: vagaData.highlightType,");
    expect(service).not.toContain("application_channel: vagaData.applicationChannel,");
    expect(service).not.toContain("dbRow.status = updates.status;");
    expect(service).not.toContain("dbRow.urgencia = updates.urgencia;");
    expect(service).not.toContain("dbRow.highlight_type = updates.highlightType;");
    expect(service).not.toContain("dbRow.application_channel = updates.applicationChannel;");
  });

  it("updateStatus do admin passa pelo portao (fiacao travada)", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain("assertValidVagaStatus(status)");
  });
});
