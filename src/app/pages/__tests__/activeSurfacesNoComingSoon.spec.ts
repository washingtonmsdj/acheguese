import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const currentDir = resolve(fileURLToPath(import.meta.url), "..");
const repoRoot = resolve(currentDir, "../../../..");

function readProjectFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

/**
 * Superfícies ativas do portal (gastronomia e eventos) não prometem
 * "em breve": quando falta dado (cardápio, horário, inscrição aberta),
 * o texto declara o estado real sem prometer prazo que ninguém controla.
 */
describe("active surfaces do not promise coming soon", () => {
  it("gastronomy declares missing menu/hours as current state", () => {
    const source = readProjectFile("src/app/pages/NordesteGastronomia.tsx");

    expect(source).not.toMatch(/em breve/i);
    expect(source).not.toContain("Cardápios online chegando");
    expect(source).toContain("Nenhum cardápio online publicado ainda");
    expect(source).toContain("· nenhum ainda");
    expect(source).toContain("· sem horários ainda");
  });

  it("event tickets declare registrations not open yet", () => {
    const source = readProjectFile(
      "src/modules/community-events/components/EventTickets.tsx",
    );

    expect(source).not.toContain("Em breve");
    expect(source).toContain("Nao abertas ainda");
    expect(source).toContain("Inscricoes nao abertas ainda");
  });

  it("events empty state does not ask the visitor to come back soon", () => {
    const source = readProjectFile(
      "src/modules/community-events/pages/EventsListResults.tsx",
    );

    expect(source).not.toMatch(/volte em breve/i);
    expect(source).toContain(
      "No momento não há eventos publicados nesta região.",
    );
  });
});
