import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const mainCount = (path: string) =>
  (read(path).match(/<main\b/g) ?? []).length;

// Inventario do marco <main> dos filhos do shell TerritoryVivo: o shell
// e <div> (com ou sem id de skip) e cada filho declara o marco em todos
// os estados. Filho novo de conta/perfil/modulo territorial entra nesta
// lista classificado, ou o guard reprova.
describe("TerritoryVivo: filhos donos do marco main", () => {
  it("shell segue div e predicado vem do helper SSOT", () => {
    const layout = read("src/app/components/AppLayoutSidebar.tsx");
    expect(layout).toContain("classifyTerritorialShellPath(pathname)");
    expect(layout).toMatch(
      /usesTerritoryVivoShell[\s\S]*?<div\s+id=\{accountUsesSettingsShell \? undefined : "main-content"\}/,
    );
    expect(read("src/core/routing/utils/territoryVivoShell.ts")).toContain(
      "territorialTransientOwnsMainLandmark",
    );
  });

  it("conta/settings: AccountSettingsShell e o marco resolvido", () => {
    expect(
      read("src/modules/profile/components/AccountSettingsShell.tsx"),
    ).toContain('<main id="main-content" tabIndex={-1}');
    const settingsPages = [
      "src/modules/profile/pages/ContaSegurancaPage.tsx",
      "src/modules/profile/pages/ContaPreferenciasPage.tsx",
      "src/modules/profile/pages/ContaEnderecosPage.tsx",
      "src/app/pages/ProfileSettingsPage.tsx",
      "src/app/pages/PrivacySettingsPage.tsx",
      "src/app/pages/NotificationPreferencesPage.tsx",
    ];
    for (const page of settingsPages) {
      expect(read(page), page).toContain("<AccountSettingsShell");
      expect(mainCount(page), page).toBe(0);
    }
    // /conta resolve pelo ContaHubLayout, que monta o mesmo shell.
    expect(read("src/modules/profile/pages/ContaHubPage.tsx")).toContain(
      "<ContaHubLayout",
    );
    expect(read("src/modules/profile/pages/ContaHubLayout.tsx")).toContain(
      "<AccountSettingsShell",
    );
  });

  it("conta: estados anteriores ao shell declaram o mesmo marco", () => {
    // Gate de sessao/delecao nas rotas settings e loading/guard do hub:
    // sem isso a tela ficava sem <main> e sem alvo de skip.
    expect(read("src/core/routing/components/ProtectedRoute.tsx")).toContain(
      "ACCOUNT_SETTINGS_SHELL_PATHS.has(location.pathname)",
    );
    const hub = read("src/modules/profile/pages/ContaHubPage.tsx");
    expect(hub.match(/<main\s+id="main-content"/g)).toHaveLength(2);
  });

  it("editar perfil e perfil publico: main do filho, sem id duplicado", () => {
    // Shell declara div#main-content; filho declara <main> sem id.
    // Editar: 4 estados (negado/404/erro/checking) + coluna resolvida.
    expect(mainCount("src/modules/profile/pages/ContaEditarPerfilPage.tsx")).toBe(5);
    // Perfil publico: loading/erro/404 na rota + pagina resolvida.
    expect(mainCount("src/core/routing/components/ProfilePublicRoute.tsx")).toBe(3);
    expect(mainCount("src/core/profiles/pages/ProfilePublicPage.tsx")).toBe(1);
    expect(read("src/core/routing/components/ProfilePublicRoute.tsx")).not.toContain(
      'id="main-content"',
    );
  });

  it("modulo territorial: resolvido e transitorio tem marco", () => {
    expect(read("src/app/pages/TerritoryPortalPage.tsx")).toContain(
      '<main id="pt-content" tabIndex={-1} data-skip-target>',
    );
    expect(mainCount("src/core/business/pages/CategoryBusinessPage.tsx")).toBe(1);
    const territorial = read("src/core/routing/components/TerritorialLayout.tsx");
    expect(territorial).toContain(
      "territorialTransientOwnsMainLandmark(pathname)",
    );
    expect(territorial).toContain(
      'const TransientElement = transientOwnsMainLandmark ? "main" : "div"',
    );
    expect(territorial.match(/ownsMainLandmark=\{transientOwnsMainLandmark\}/g)).toHaveLength(2);
    // Entrada/coming-soon/not-found ja declaram o proprio marco.
    for (const file of [
      "src/core/routing/components/TerritoryCityEntry.tsx",
      "src/core/routing/components/TerritoryComingSoon.tsx",
      "src/app/pages/NotFound.tsx",
    ]) {
      expect(mainCount(file), file).toBe(1);
    }
  });
});
