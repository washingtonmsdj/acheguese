import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DashboardAnalytics } from "../sections/DashboardAnalytics";
import { DashboardOverview } from "../sections/DashboardOverview";
import { DashboardPublications } from "../sections/DashboardPublications";
import { DashboardTeam } from "../sections/DashboardTeam";
import { DashboardSidebarStats } from "../sidebar/DashboardSidebarStats";
import type {
  DashboardChannelView,
  DashboardPublicationView,
  DashboardTerritoryView,
} from "../../types/agentDashboardViewModels";

// Onda 279 — dashboard do agente de comunicacao: 37 botoes, 3 handlers,
// nenhum escrevendo; metricas inventadas (12.5k, 45.2k, +12%, zeros) e
// erro de leitura virando "nenhum canal/vazio". Trava: todo <Button> do
// agent-dashboard tem onClick ou asChild, nenhuma metrica sem fonte volta,
// e erro+retry ficam expostos hook -> pagina.

const channel: DashboardChannelView = { id: "c1", slug: "canal", public_name: "Canal" };
const now = new Date().toISOString();
const old = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
const publications: DashboardPublicationView[] = [
  { id: "p1", title: "Recente", content: "a", created_at: now, status: "published" },
  { id: "p2", title: "Antiga", content: "b", created_at: old, status: "published" },
];
const territories: DashboardTerritoryView[] = [{ id: "t1", name: "Centro" }];

const dashboardDir = join(process.cwd(), "src/modules/communication-territorial/agent-dashboard");
const moduleDir = join(process.cwd(), "src/modules/communication-territorial");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : tsxFiles(path);
    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

describe("dashboard comunicacao onda279", () => {
  it("overview/sidebar mostram so contagens reais carregadas", () => {
    render(
      <>
        <DashboardOverview channel={channel} publications={publications} territories={territories} drafts={[]} />
        <DashboardSidebarStats channel={channel} publications={publications} territories={territories} />
      </>,
    );
    expect(screen.getAllByText("2").length).toBeGreaterThan(0);
    expect(screen.queryByText(/12\.5k|45\.2k|3\.8k|1\.2k|\+12%|\+8%|Alcance/)).toBeNull();
  });

  it("analytics deriva dos dados (30 dias) sem zeros/percentuais inventados", () => {
    render(<DashboardAnalytics channel={channel} publications={publications} />);
    expect(screen.getByText("Publicadas nos últimos 30 dias")).toBeTruthy();
    expect(screen.getByText("Recente")).toBeTruthy();
    expect(screen.queryByText(/Visualizações Totais|Engajamento|0%/)).toBeNull();
  });

  it("publicacoes/equipe sem botoes mortos nem afirmacao falsa de vazio", () => {
    render(
      <>
        <DashboardPublications channel={channel} publications={publications} territories={territories} />
        <DashboardTeam channel={channel} />
      </>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/0 visualizações|0 comentários|Nenhum membro adicional/)).toBeNull();
    expect(screen.getByText(/membros do canal ainda não são carregados/)).toBeTruthy();
  });

  it("todo Button do agent-dashboard tem handler ou link (asChild)", () => {
    for (const file of tsxFiles(dashboardDir)) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/<Button\b[^>]*>/gs)) {
        expect(match[0], file).toMatch(/onClick|asChild/);
      }
      expect(source, file).not.toMatch(/12\.5k|45\.2k|3\.8k|1\.2k|\+8\.2%|0 seguidores|0 publicações/);
    }
  });

  it("erro de leitura nao vira vazio: hook expoe erro e pagina oferece retry", () => {
    const hook = readFileSync(join(moduleDir, "hooks/useCommunicationAgentDashboardData.ts"), "utf8");
    const page = readFileSync(join(moduleDir, "pages/CommunicationAgentDashboard.tsx"), "utf8");
    expect(hook).toContain("channelsError");
    expect(hook).toContain("dataError");
    expect(hook).toContain("refetchAll");
    expect(page).toContain("Erro ao carregar o dashboard");
    expect(page).toContain("Tentar novamente");
    expect(page).toContain("!loadError && (!channels");
  });
});
