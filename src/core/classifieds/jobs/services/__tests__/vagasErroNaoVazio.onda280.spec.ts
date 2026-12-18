import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 280 — vagas: erro != vazio.
 * As leituras secundarias (urgentes, destaque, relacionadas, empresa,
 * bairros e o fallback por localizacao) convertiam qualquer falha do
 * banco em []: a superficie mostrava "nenhuma vaga"/secao ausente
 * quando na verdade a leitura tinha falhado, sem retry possivel.
 * Agora erro lanca (React Query expoe isError/refetch) e [] fica so
 * pro vazio provado (sem linhas, vaga base inexistente, sem criterio
 * de semelhanca, nenhum bairro contado).
 */

type Result = { data: unknown; error: { code?: string; message: string } | null };

const queue: Result[] = [];

function builder() {
  const self: Record<string, unknown> = {};
  for (const method of ["select", "eq", "neq", "in", "or", "order", "limit", "range"]) {
    self[method] = () => self;
  }
  self.single = () => Promise.resolve(queue.shift());
  self.then = (
    onFulfilled?: (value: Result) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(queue.shift()).then(onFulfilled, onRejected);
  return self;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => builder() },
}));
vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: { track: vi.fn(async () => undefined) },
}));
vi.mock("@/core/engagement/services/ProfileSavedEntityService", () => ({
  ProfileSavedEntityService: {},
}));

const fail: Result = { data: null, error: { code: "XX000", message: "boom" } };
const empty: Result = { data: [], error: null };

async function loadService() {
  vi.resetModules();
  const mod = await import("../VagasService");
  return mod.VagasService;
}

beforeEach(() => {
  queue.length = 0;
});

describe("vagas onda280 — erro lanca, vazio provado segue []", () => {
  it("urgentes: erro do banco lanca; sem linhas e []", async () => {
    const service = await loadService();
    queue.push(fail);
    await expect(service.getVagasUrgentes("loc-1")).rejects.toThrow(
      "Falha ao buscar vagas urgentes: boom",
    );
    queue.push(empty);
    await expect(service.getVagasUrgentes("loc-1")).resolves.toEqual([]);
  });

  it("destaque: erro do banco lanca; sem linhas e []", async () => {
    const service = await loadService();
    queue.push(fail);
    await expect(service.getVagasDestaque("loc-1")).rejects.toThrow(
      "Falha ao buscar vagas em destaque: boom",
    );
    queue.push(empty);
    await expect(service.getVagasDestaque("loc-1")).resolves.toEqual([]);
  });

  it("coluna ausente: lanca sem fallback que rotule recente como urgente (295B)", async () => {
    const service = await loadService();
    queue.push({
      data: null,
      error: { code: "42703", message: "column urgencia does not exist" },
    });
    await expect(service.getVagasUrgentes("loc-1")).rejects.toThrow(
      "Falha ao buscar vagas urgentes: column urgencia does not exist",
    );
    expect(queue).toHaveLength(0);
  });

  it("relacionadas: erro na vaga base lanca; base inexistente e []", async () => {
    const service = await loadService();
    queue.push(fail);
    await expect(service.getVagasRelacionadas("v1", "loc-1")).rejects.toThrow(
      "Falha ao buscar vagas relacionadas: boom",
    );
    queue.push({ data: null, error: { code: "PGRST116", message: "no rows" } });
    await expect(service.getVagasRelacionadas("v1", "loc-1")).resolves.toEqual([]);
  });

  it("relacionadas: base sem categoria/tags e [] sem consultar; tags null nao derruba", async () => {
    const service = await loadService();
    queue.push({ data: { categoria: null, tags: null }, error: null });
    await expect(service.getVagasRelacionadas("v1", "loc-1")).resolves.toEqual([]);
    expect(queue).toHaveLength(0);
  });

  it("relacionadas: erro na lista lanca", async () => {
    const service = await loadService();
    queue.push({ data: { categoria: "saude", tags: [] }, error: null }, fail);
    await expect(service.getVagasRelacionadas("v1", "loc-1")).rejects.toThrow(
      "Falha ao buscar vagas relacionadas: boom",
    );
  });

  it("empresa: erro lanca; sem linhas e []", async () => {
    const service = await loadService();
    queue.push(fail);
    await expect(service.getVagasByEmpresa("emp-1")).rejects.toThrow(
      "Falha ao buscar vagas da empresa: boom",
    );
    queue.push(empty);
    await expect(service.getVagasByEmpresa("emp-1")).resolves.toEqual([]);
  });

  it("bairros: erro nas vagas e erro ao resolver locations lancam; sem vagas e []", async () => {
    const service = await loadService();
    queue.push(fail);
    await expect(service.getBairrosComVagas("loc-1")).rejects.toThrow(
      "Falha ao buscar bairros com vagas: boom",
    );
    queue.push({ data: [{ location_id: "b1" }], error: null }, fail);
    // Resolucao delegada ao owner core/location (findByIds lanca).
    await expect(service.getBairrosComVagas("loc-1")).rejects.toThrow("boom");
    queue.push(empty);
    await expect(service.getBairrosComVagas("loc-1")).resolves.toEqual([]);
  });
});

describe("vagas onda280 — superficies honestas com retry", () => {
  const read = (path: string) => readFileSync(path, "utf8");

  it("detalhe separa erro de leitura de vaga inexistente e oferece retry", () => {
    const page = read("src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx");
    expect(page).toContain("if (isError) {");
    expect(page).toContain("Não foi possível carregar a vaga");
    expect(page).toContain("onClick={() => refetch()}");
    expect(page).not.toContain("if (isError || !vaga)");
    expect(page).toContain("isErrorRelacionadas");
    expect(page).toContain("isErrorEmpresa");
  });

  it("candidatura interna pos-envio aponta p/ status real (284B), sem inventar", () => {
    const page = read("src/modules/classifieds/jobs/pages/VagaDetailPublicPage.tsx");
    expect(page).toContain("appliedInternal");
    expect(page).toContain("Acompanhe o status da candidatura nesta página");
    expect(page).not.toContain("A empresa recebeu sua candidatura pela plataforma.");
  });

  it("listagem publica expoe erro das leituras secundarias com retry por secao", () => {
    const page = read("src/modules/classifieds/jobs/pages/VagasPublicPage.tsx");
    expect(page).toContain("isErrorUrgentes");
    expect(page).toContain("isErrorBairros");
    expect(page).toContain("onRetry={refetch}");
    const section = read("src/modules/classifieds/jobs/sections/VagasListagemSection.tsx");
    expect(section).toContain("<VagasError onRetry={onRetry} />");
    expect(section).not.toContain("window.location.reload");
  });

  // Listagem alternativa legada removida na onda 288B (sem rota).
});
