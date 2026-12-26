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
  it("moldura segue div e predicado vem do helper SSOT", () => {
    const layout = read("src/app/components/AppLayoutSidebar.tsx");
    expect(layout).toContain("classifyTerritorialShellPath(pathname)");
    expect(layout.replace(/\/\/.*$/gm, "")).not.toMatch(/<main\b/);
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
      "usesAccountSettingsShell(location.pathname)",
    );
    // Espera, falha e perfil ausente: NoticeLoading e NoticePage são <main>.
    const hub = read("src/modules/profile/pages/ContaHubPage.tsx");
    expect(hub.match(/<Notice(?:Loading|Page)\b/g)).toHaveLength(3);
    expect(mainCount("src/shared/components/states/NoticePage.tsx")).toBe(2);
  });

  it("editar perfil e perfil publico: main do filho, sem id duplicado", () => {
    // Editar: espera, falha e formulario usam a moldura da conta, dona do <main>.
    expect(mainCount("src/modules/profile/pages/ContaEditarPerfilPage.tsx")).toBe(0);
    expect(
      read("src/modules/profile/pages/ContaEditarPerfilPage.tsx").match(/<AccountSettingsShell\b/g),
    ).toHaveLength(3);
    // Perfil publico: loading/erro/404 na rota + pagina resolvida.
    expect(
      read("src/core/routing/components/ProfilePublicRoute.tsx").match(
        /<Notice(?:Loading|Page)\b/g,
      ),
    ).toHaveLength(3);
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
    // Espera, falha, em breve e não encontrado usam a tela de aviso única.
    for (const file of [
      "src/core/routing/components/TerritorialLayout.tsx",
      "src/core/routing/components/TerritoryCityEntry.tsx",
      "src/core/routing/components/TerritoryComingSoon.tsx",
      "src/app/pages/NotFound.tsx",
    ]) {
      expect(read(file), file).toContain("components/states/NoticePage");
      expect(read(file), file).toMatch(/<NoticePage\b/);
    }
  });
});
