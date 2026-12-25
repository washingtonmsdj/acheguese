import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CANDIDATURA_STATUS_LABELS } from "../../types/vagas.types";

/**
 * Onda 284B — candidatura interna ganha leitura de status.
 * Antes so havia o insert (applyToVaga): quem voltava a pagina da
 * vaga nao via status nenhum, o botao seguia ativo e o reclique so
 * colhia "Voce ja se candidatou" (beco sem saida; a onda 280 so
 * declarou o estado de sessao). A policy vaga_applications_select
 * ja permitia ao candidato ler a propria linha — faltava o cliente.
 * Agora getMinhaCandidatura le com filtro duplo vaga+candidato
 * (o dono da vaga tambem pode ler as candidaturas dela; sem o
 * filtro de candidato ele veria a de outra pessoa como se fosse
 * dele), ausencia provada e null e erro lanca (erro != vazio).
 */

type Result = {
  data: unknown;
  error: { code?: string; message: string } | null;
};

const queue: Result[] = [];
const calls: Array<{ table: string; eq: Array<[string, unknown]> }> = [];

function builder(table: string) {
  const record = { table, eq: [] as Array<[string, unknown]> };
  calls.push(record);
  const self: Record<string, unknown> = {};
  self.select = () => self;
  self.eq = (column: string, value: unknown) => {
    record.eq.push([column, value]);
    return self;
  };
  self.single = () => Promise.resolve(queue.shift());
  return self;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => builder(table) },
}));
vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: { track: vi.fn(async () => undefined) },
}));
vi.mock("@/core/engagement/services/ProfileSavedEntityService", () => ({
  ProfileSavedEntityService: {},
}));

async function loadService() {
  vi.resetModules();
  const mod = await import("../VagasService");
  return mod.VagasService;
}

const row = {
  id: "cand-1",
  vaga_id: "vaga-1",
  candidato_profile_id: "perfil-1",
  status: "shortlisted",
  mensagem: "Tenho experiencia.",
  curriculo_url: null,
  resposta_empresa: "Vamos conversar?",
  responded_at: "2026-12-17T12:00:00.000Z",
  created_at: "2026-12-16T12:00:00.000Z",
  updated_at: "2026-12-17T12:00:00.000Z",
};

beforeEach(() => {
  queue.length = 0;
  calls.length = 0;
});

describe("minhaCandidatura onda284B — leitura honesta", () => {
  it("le a propria candidatura com filtro duplo vaga+candidato", async () => {
    const service = await loadService();
    queue.push({ data: row, error: null });
    const candidatura = await service.getMinhaCandidatura("vaga-1", "perfil-1");
    expect(candidatura?.status).toBe("shortlisted");
    expect(candidatura?.respostaEmpresa).toBe("Vamos conversar?");
    expect(calls).toEqual([
      {
        table: "vaga_applications",
        eq: [
          ["vaga_id", "vaga-1"],
          ["candidato_profile_id", "perfil-1"],
        ],
      },
    ]);
  });

  it("ausencia provada (PGRST116) e null — nao candidatado de verdade", async () => {
    const service = await loadService();
    queue.push({ data: null, error: { code: "PGRST116", message: "no rows" } });
    await expect(
      service.getMinhaCandidatura("vaga-1", "perfil-1"),
    ).resolves.toBeNull();
  });

  it("erro do banco lanca — nunca vira 'nao candidatado'", async () => {
    const service = await loadService();
    queue.push({ data: null, error: { code: "XX000", message: "boom" } });
    await expect(
      service.getMinhaCandidatura("vaga-1", "perfil-1"),
    ).rejects.toThrow("Falha ao buscar sua candidatura: boom");
  });

  it("identificacao ausente recusa sem consultar (sem null fingido)", async () => {
    const service = await loadService();
    await expect(service.getMinhaCandidatura("", "perfil-1")).rejects.toThrow(
      "identificacao ausente",
    );
    await expect(service.getMinhaCandidatura("vaga-1", "  ")).rejects.toThrow(
      "identificacao ausente",
    );
    expect(calls).toHaveLength(0);
  });

  it("status desconhecido e erro explicito, nao rotulo inventado", async () => {
    const service = await loadService();
    queue.push({ data: { ...row, status: "sumiu" }, error: null });
    await expect(
      service.getMinhaCandidatura("vaga-1", "perfil-1"),
    ).rejects.toThrow(/status is invalid/);
  });

  it("linha de outro candidato/vaga nao e exibida como minha", async () => {
    const service = await loadService();
    queue.push({
      data: { ...row, candidato_profile_id: "outra-pessoa" },
      error: null,
    });
    await expect(
      service.getMinhaCandidatura("vaga-1", "perfil-1"),
    ).rejects.toThrow("registro divergente");
  });

  it("labels SSOT cobrem os 5 status do CHECK, sem sobra", () => {
    expect(Object.keys(CANDIDATURA_STATUS_LABELS).sort()).toEqual([
      "hired",
      "pending",
      "rejected",
      "shortlisted",
      "viewed",
    ]);
    for (const label of Object.values(CANDIDATURA_STATUS_LABELS)) {
      expect(label.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("minhaCandidatura onda284B — fiacao hook/pagina", () => {
  const read = (path: string) => readFileSync(path, "utf8");

  it("hook so le no canal internal, fora o dono, e expoe erro/retry", () => {
    const hook = read("src/modules/classifieds/jobs/hooks/useVagaDetail.ts");
    expect(hook).toContain("VagasService.getMinhaCandidatura(vaga!.id, activeProfile!.id)");
    expect(hook).toContain("vaga.applicationChannel === 'internal'");
    expect(hook).toContain("activeProfile.id !== vaga.ownerProfileId");
    expect(hook).toContain("isErrorMinhaCandidatura");
    expect(hook).toContain("refetchMinhaCandidatura");
    // Pos-envio usa o retorno persistido; erro de duplicidade rele.
    expect(hook).toContain("queryClient.setQueryData(candidaturaQueryKey, candidatura)");
    expect(hook).toContain("invalidateQueries({ queryKey: candidaturaQueryKey })");
  });

  it("pagina mostra status/resposta e erro com retry, sem botao no erro", () => {
    const page = read(
      "src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx",
    );
    expect(page).toContain("CANDIDATURA_STATUS_LABELS[candidatura.status]");
    expect(page).toContain("Resposta da empresa");
    expect(page).toContain("Não foi possível verificar sua candidatura nesta vaga.");
    expect(page).toContain("onClick={onRetryCandidatura}");
    expect(page).toContain("Verificando candidatura...");
    expect(page).toContain(
      "Sua candidatura foi registrada. Acompanhe o status nesta página.",
    );
    expect(page).not.toContain(
      "A empresa recebeu sua candidatura pela plataforma.",
    );
    // Status vem antes do CTA de vaga encerrada: resposta nao some.
    expect(page.indexOf("if (candidatura)")).toBeLessThan(
      page.indexOf("if (!canApplyToVaga(vaga))"),
    );
    expect(page.indexOf("if (isErrorCandidatura)")).toBeLessThan(
      page.indexOf("if (!canApplyToVaga(vaga))"),
    );
  });
});
