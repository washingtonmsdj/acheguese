import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

function walkProductionFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      walkProductionFiles(full, acc);
    } else if (
      /\.tsx?$/.test(entry.name) &&
      !/\.(spec|test)\./.test(entry.name)
    ) {
      acc.push(full);
    }
  }
  return acc;
}

const SRC_ROOT = resolve(process.cwd(), "src");
const productionFiles = walkProductionFiles(SRC_ROOT).map((full) =>
  full.slice(SRC_ROOT.length + 1).split("\\").join("/"),
);

function filesMatching(pattern: RegExp): string[] {
  return productionFiles
    .filter((rel) => pattern.test(readProjectFile(`src/${rel}`)))
    .sort();
}

const READ_SERVICE =
  "src/core/mobility/delivery/services/OrderDeliveryLinkReadService.ts";

describe("entregas: consumidores do snapshot de tracking (mobilidade-entregas-16)", () => {
  it("o servico de leitura do vinculo so e importado pelos 4 arquivos conhecidos", () => {
    // Auditoria da onda 16: nenhum consumidor fora da cadeia conhecida
    // (Central incluida) importa a fronteira de leitura do vinculo.
    // Import novo aqui exige revisar a projecao e este mapa.
    expect(
      filesMatching(/from\s+["'][^"']*OrderDeliveryLinkReadService["']/),
    ).toEqual([
      "core/mobility/delivery/services/OrderDeliveryLinkService.ts",
      "core/mobility/delivery/services/orderDeliveryTrackingView.ts",
      "modules/business/gastronomy/services/OrderService.ts",
      "modules/mobility/components/BusinessOrderDeliveryTrackingCard.tsx",
    ]);
  });

  it("o snapshot de tracking so sai por getTrackingSnapshotByOrderId nos 2 hooks conhecidos", () => {
    // Fora o servico que define o metodo (e a mencao documental no
    // cabecalho da fronteira de leitura), so os 2 hooks referenciam o
    // snapshot: o da gastronomia e o da empresa/Central.
    const refs = filesMatching(/getTrackingSnapshotByOrderId/).filter(
      (rel) => `src/${rel}` !== READ_SERVICE,
    );
    expect(refs).toEqual([
      "core/mobility/delivery/services/OrderDeliveryLinkService.ts",
      "modules/business/gastronomy/hooks/useOrderTracking.ts",
      "modules/mobility/hooks/useBusinessOrderDeliveryTracking.ts",
    ]);
  });

  it("getLatestByOrderId e getByRideId so sao chamados pelo OrderDeliveryLinkService", () => {
    for (const method of ["getLatestByOrderId", "getByRideId"]) {
      const callers = filesMatching(new RegExp(`\\.${method}\\(`)).filter(
        (rel) => `src/${rel}` !== READ_SERVICE,
      );
      expect(callers).toEqual([
        "core/mobility/delivery/services/OrderDeliveryLinkService.ts",
      ]);
    }
  });

  it("getLatestPricingByOrderId (preco, projecao minima) so e chamado pelo OrderService da gastronomia", () => {
    const callers = filesMatching(/\.getLatestPricingByOrderId\(/).filter(
      (rel) => `src/${rel}` !== READ_SERVICE,
    );
    expect(callers).toEqual([
      "modules/business/gastronomy/services/OrderService.ts",
    ]);
  });

  it("a Central le o tracking so pela cadeia sancionada (tela -> painel -> card -> hook)", () => {
    const screen = readProjectFile(
      "src/modules/mobility/pages/BusinessOrdersScreen.tsx",
    );
    const panel = readProjectFile(
      "src/modules/mobility/components/BusinessOrdersPanel.tsx",
    );
    // A tela da Central (rota /central/empresas/:id/pedidos) nao conhece
    // a tabela nem a fronteira de leitura: quem le o snapshot e o card,
    // pelo hook da cadeia.
    expect(screen).not.toContain("ride_requests");
    expect(screen).not.toContain("OrderDeliveryLink");
    expect(panel).toContain("BusinessOrderDeliveryTrackingCard");
    expect(panel).toContain("useBusinessOrderDeliveryTracking");
    const card = readProjectFile(
      "src/modules/mobility/components/BusinessOrderDeliveryTrackingCard.tsx",
    );
    // O card e apresentacional: recebe o snapshot por prop, importa
    // so o TIPO da fronteira e nao chama nenhum metodo dela.
    expect(card).not.toMatch(/\.from\(\s*["']ride_requests["']\)/);
    expect(card).not.toContain("OrderDeliveryLinkReadService.");
  });

  it("leituras diretas de ride_requests em producao sao exatamente as 7 fronteiras conhecidas", () => {
    // Fora da fronteira do vinculo: consultas do proprio passageiro/
    // motorista (mobility.queries), pontos de embarque, estatisticas de
    // atividade e as 3 leituras de admin. Leitura direta nova (ex.: uma
    // tela da Central montando o tracking por conta propria) quebra
    // esta trava e exige passar pela fronteira do vinculo.
    expect(filesMatching(/\.from\(\s*["']ride_requests["']\)/)).toEqual([
      "core/admin/services/AdminDriverLifecycleMetricsService.ts",
      "core/admin/services/AdminMobilityAnalyticsReadService.ts",
      "core/admin/services/AdminMotoboyReadService.ts",
      "core/mobility/delivery/services/OrderDeliveryLinkReadService.ts",
      "core/mobility/services/BoardingPointService.ts",
      "core/mobility/services/DriverActivityStatsService.ts",
      "core/mobility/services/mobility.queries.ts",
    ]);
  });

  it("a leitura de admin do motoboy e fronteira separada: nao le o snapshot de tracking", () => {
    const admin = readProjectFile(
      "src/core/admin/services/AdminMotoboyReadService.ts",
    );
    // Fronteira operacional propria (lista/agregados de admin, projecao
    // DELIVERY_SELECT): nao importa a fronteira do vinculo, nao chama o
    // snapshot e a projecao nao carrega os campos de tracking (prova de
    // entrega, coordenadas de rota, origem/destino).
    expect(admin).not.toContain("OrderDeliveryLinkReadService");
    expect(admin).not.toContain("getTrackingSnapshotByOrderId");
    const selectBody = admin.slice(
      admin.indexOf("const DELIVERY_SELECT"),
      admin.indexOf("];", admin.indexOf("const DELIVERY_SELECT")),
    );
    for (const trackingField of [
      "proof_of_delivery",
      "origin_lat",
      "origin_lng",
      "destination_lat",
      "destination_lng",
    ]) {
      expect(selectBody).not.toContain(trackingField);
    }
  });
});
