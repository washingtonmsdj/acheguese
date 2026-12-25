import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

// Onda 282 (legados lote 3): páginas/utils provados órfãos em efaa193 —
// 0 importadores no import graph e 0 referências (símbolo/basename) em
// src/tests/tools/api via git grep. SSOT sem legado: apagados, sem shim;
// este guard impede o retorno (mesmo padrão da onda 280).
const RETIRED = [
  "src/core/maps/utils/createCirclePolygon.ts",
  "src/modules/admin/pages/AdminPontosTuristicos.tsx",
  "src/modules/business/pages/CupomDetailPage.tsx",
  "src/modules/business/pages/CuponsPage.tsx",
  "src/modules/central/pages/CentralComunicacaoPage.tsx",
  "src/modules/central/pages/motoboy/CentralMotoboyCadastroPage.tsx",
  "src/modules/central/pages/motoboy/CentralMotoboyConfiguracoesPage.tsx",
  "src/modules/central/pages/motoboy/CentralMotoboyDisponibilidadePage.tsx",
  "src/modules/central/pages/motoboy/CentralMotoboyEntregasPage.tsx",
  "src/modules/central/pages/motoboy/CentralMotoboyGanhosPage.tsx",
  "src/modules/central/pages/motorista/CentralMotoristaCadastroPage.tsx",
  "src/modules/central/pages/motorista/CentralMotoristaConfiguracoesPage.tsx",
  "src/modules/central/pages/motorista/CentralMotoristaCorridasPage.tsx",
  "src/modules/central/pages/motorista/CentralMotoristaDisponibilidadePage.tsx",
  "src/modules/central/pages/motorista/CentralMotoristaGanhosPage.tsx",
  "src/modules/classifieds/pages/EditarClassificadoPage.tsx",
  "src/modules/community-events/pages/EventsOrganizerAnalyticsPage.tsx",
] as const;

const RETIRED_SYMBOLS = [
  "createCirclePolygon",
  "AdminPontosTuristicos",
  "CupomDetailPage",
  "CuponsPage",
  "CentralComunicacaoPage",
  "CentralMotoboyCadastroPage",
  "CentralMotoboyConfiguracoesPage",
  "CentralMotoboyDisponibilidadePage",
  "CentralMotoboyEntregasPage",
  "CentralMotoboyGanhosPage",
  "CentralMotoristaCadastroPage",
  "CentralMotoristaConfiguracoesPage",
  "CentralMotoristaCorridasPage",
  "CentralMotoristaDisponibilidadePage",
  "CentralMotoristaGanhosPage",
  "EditarClassificadoPage",
  "EventsOrganizerAnalyticsPage",
] as const;

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) yield full;
  }
}

describe("retired orphan pages/utils (onda 282 lote 3)", () => {
  it("keeps callerless legacy pages/utils deleted", () => {
    for (const relativePath of RETIRED) {
      expect(fs.existsSync(path.join(ROOT, relativePath)), relativePath).toBe(
        false,
      );
    }
  });

  it("does not reintroduce retired symbols anywhere in src", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(path.join(ROOT, "src"))) {
      const content = fs.readFileSync(file, "utf8");
      for (const symbol of RETIRED_SYMBOLS) {
        if (new RegExp(`\\b${symbol}\\b`).test(content)) {
          offenders.push(`${path.relative(ROOT, file)}: ${symbol}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
