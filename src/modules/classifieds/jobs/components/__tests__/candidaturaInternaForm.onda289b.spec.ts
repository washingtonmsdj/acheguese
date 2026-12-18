import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateCandidaturaInternaForm } from "../candidaturaInternaForm";

const base = { mensagem: "", curriculoUrl: "", consentimento: true };

describe("candidatura interna — formulário (onda 289B, D4/275)", () => {
  it("sem consentimento não envia (fail-closed)", () => {
    const r = validateCandidaturaInternaForm({ ...base, consentimento: false });
    expect(r.ok).toBe(false);
  });

  it("campos vazios/espaços viram ausentes, não string vazia", () => {
    expect(
      validateCandidaturaInternaForm({ ...base, mensagem: "  ", curriculoUrl: " " }),
    ).toEqual({ ok: true, payload: {} });
  });

  it("mensagem e currículo válidos vão trimados no payload", () => {
    expect(
      validateCandidaturaInternaForm({
        mensagem: "  Tenho experiência. ",
        curriculoUrl: " https://candidato.com/cv.pdf ",
        consentimento: true,
      }),
    ).toEqual({
      ok: true,
      payload: {
        mensagem: "Tenho experiência.",
        curriculoUrl: "https://candidato.com/cv.pdf",
      },
    });
  });

  it("currículo sem http(s) é recusado pelo SSOT do core", () => {
    const r = validateCandidaturaInternaForm({
      ...base,
      curriculoUrl: "candidato.com/cv.pdf",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/curriculo/);
  });

  it("mensagem acima do limite é recusada, não truncada em silêncio", () => {
    const r = validateCandidaturaInternaForm({
      ...base,
      mensagem: "m".repeat(1001),
    });
    expect(r.ok).toBe(false);
  });

  it("fiação: página abre o diálogo no canal interno e hook repassa currículo", () => {
    const page = readFileSync(
      "src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx",
      "utf8",
    );
    const hook = readFileSync(
      "src/modules/classifieds/jobs/hooks/useVagaDetail.ts",
      "utf8",
    );
    expect(page).toContain("CandidaturaInternaDialog");
    expect(page).toContain("setCandidaturaOpen(true)");
    expect(hook).toContain("curriculoUrl: input?.curriculoUrl");
    expect(hook).toContain("mensagem: input?.mensagem");
  });
});
