#!/usr/bin/env tsx

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Raiz = repo do próprio script (nunca cwd: cwd errado escaneava outra
// árvore e podia passar verde). Arg opcional só para fixture de teste.
const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : SCRIPT_ROOT;
if (process.argv.length > 3) {
  console.error("usage: validate-visual-ssot.ts [fixture-root]");
  process.exit(2);
}

const CANONICAL_BRAND_TOKENS = [
  '--brand-petroleum: 178.636 55% 15.686%;',
  '--brand-solar: 45.629 87.435% 62.549%;',
  '--brand-surface: 75 33.333% 97.647%;',
  '--brand-text: 177.143 24.706% 16.667%;',
  '--brand-text-secondary: 156.667 8.491% 38%;',
] as const;

const MIGRATED_RUNTIME_FILES = [
  'src/app/components/auth/AuthBrandHeader.tsx',
  'src/app/components/auth/AuthFooter.tsx',
  'src/app/components/auth/auth-concept-layout.css',
  'src/app/pages/LoginPage.tsx',
  'src/app/pages/EmailChangeConfirmationPage.tsx',
  'src/app/pages/ResetPasswordPage.tsx',
  'src/app/features/onboarding/pages/CadastroPage.tsx',
  'src/app/features/onboarding/pages/CadastroConfirmacaoPage.tsx',
  'src/app/features/onboarding/pages/CadastroPrimeiroAcessoPage.tsx',
  'src/app/features/onboarding/pages/AceiteTermosPage.tsx',
  'src/app/pages/PreLaunchLandingPage.tsx',
  'src/app/pages/PreLaunchLandingPage.css',
  'src/core/community-feed/components/CommentsModal.tsx',
  'src/shared/components/grupos/GruposHeader.tsx',
  'src/shared/components/grupos/CreateGroupDialog.tsx',
  'src/core/community-groups/pages/GrupoDetailPage.tsx',
  'src/core/community-groups/pages/GrupoDetailChat.tsx',
  'src/core/community-groups/pages/GrupoDetailInfoPanel.tsx',
  'src/core/community-groups/pages/GrupoDetailMembersPanel.tsx',
  'src/core/mobility/components/RideTrackingMap.tsx',
  'src/core/mobility/components/driver/DriverEarningsCard.tsx',
  'src/core/mobility/components/driver/DriverNotifications.tsx',
  'src/core/mobility/components/driver/DriverSettingsPanel.tsx',
  'src/core/mobility/components/driver/MotoboyDeliveryActions.tsx',
  'src/core/mobility/components/driver/WeeklyEarningsChart.tsx',
  'src/modules/mobility/components/ActiveRideWidget.tsx',
  'src/modules/mobility/components/BoardingPointsPanel.tsx',
  'src/modules/mobility/components/DriverOfferCard.tsx',
  'src/modules/mobility/components/EmergencyButton.tsx',
  'src/modules/mobility/components/NeighborRankingPanel.tsx',
  'src/modules/mobility/components/ShareRideButton.tsx',
  'src/core/mobility/components/StatusBadge.tsx',
  'src/modules/mobility/components/chat/ChatWindow.tsx',
  'src/modules/mobility/components/chat/MobilityChatList.tsx',
  'src/modules/mobility/components/driver/CancelRideDialog.tsx',
  'src/modules/mobility/components/driver/CompleteRideDialog.tsx',
  'src/modules/mobility/components/driver/DriverQuickActions.tsx',
  'src/modules/mobility/components/driver/DriverSubscriptionCard.tsx',
  'src/modules/mobility/components/driver/RatePassengerDialog.tsx',
  'src/modules/mobility/components/passenger/ActiveRideCard.tsx',
  'src/modules/mobility/components/passenger/OperationalPinCard.tsx',
  'src/modules/mobility/components/passenger/PassengerRideHistory.tsx',
  'src/modules/mobility/components/passenger/RateDriverModal.tsx',
  'src/modules/mobility/components/passenger/RideCompletionConfirmation.tsx',
  'src/modules/mobility/components/passenger/ride-card/DriverInfo.tsx',
  'src/modules/mobility/components/passenger/ride-card/RideCardHeader.tsx',
  'src/modules/mobility/components/passenger/ride-card/RideInfo.tsx',
  'src/modules/mobility/components/passenger/ride-card/RideRoute.tsx',
  'src/modules/mobility/components/MobilidadeLeftSidebar.tsx',
  'src/modules/mobility/components/MobilidadeRightSidebar.tsx',
  'src/modules/mobility/pages/MotoboyPage.tsx',
  'src/modules/mobility/pages/MotoristaPage.tsx',
  'src/modules/mobility/pages/PassageiroPage.tsx',
  'src/core/admin/drivers/pages/AdminMotoristasPage.tsx',
  'src/modules/admin/components/AdminAccessDenied.tsx',
  'src/modules/admin/components/user-detail/ActivityTab.tsx',
  'src/modules/admin/components/user-detail/AnalyticsTab.tsx',
  'src/modules/admin/components/user-detail/DriverDataTab.tsx',
  'src/modules/admin/components/user-detail/HistoryTab.tsx',
  'src/modules/admin/components/user-detail/ReportsTab.tsx',
  'src/modules/admin/components/user-detail/SuspendUserDialog.tsx',
  'src/modules/admin/components/user-detail/UserActionsCard.tsx',
  'src/modules/admin/components/user-detail/UserContactTab.tsx',
  'src/modules/admin/pages/AdminAnalyticsMobilidade.tsx',
  'src/modules/admin/pages/AdminLayout.tsx',
  'src/modules/admin/pages/AdminCupons.tsx',
  'src/modules/admin/pages/AdminEventos.tsx',
  'src/modules/admin/pages/AdminMensagens.tsx',
  'src/modules/admin/pages/AdminModeracao.tsx',
  'src/modules/admin/pages/AdminOperacoes.tsx',
  'src/modules/admin/pages/AdminPontosEmbarque.tsx',
  'src/modules/admin/pages/AdminRealtimeDashboard.tsx',
  'src/modules/admin/pages/AdminReivindicacoes.tsx',
  'src/modules/admin/pages/AdminServicos.tsx',
  'src/modules/central/components/CentralLayout.tsx',
  'src/modules/central/components/CentralHeader.tsx',
  'src/modules/central/components/CentralNavigation.tsx',
  'src/modules/central/pages/CentralHubPage.tsx',
  'src/modules/central/pages/CentralEmpresasPage.tsx',
  'src/modules/central/pages/CentralEmpresasPage.css',
  'src/core/profiles/components/hub/BusinessModulesSection.tsx',
  'src/core/profiles/components/ProfileMembersManager.tsx',
  'src/modules/profile/pages/ContaHubPage.tsx',
  'src/modules/profile/pages/ContaHubLayout.tsx',
  'src/modules/profile/pages/ContaEditarPerfilPage.tsx',
  'src/modules/profile/components/AccountSettingsShell.tsx',
  'src/modules/profile/pages/ContaPreferenciasPage.tsx',
  'src/app/pages/NotificationPreferencesPage.tsx',
  'src/app/pages/NotificationsPage.tsx',
  'src/app/pages/MessagingInboxPage.tsx',
  'src/modules/messaging/pages/MensagensPage.tsx',
  'src/modules/messaging/pages/MensagensPage.css',
  'src/modules/profile/pages/ContaSegurancaPage.tsx',
  'src/app/pages/PrivacySettingsPage.tsx',
  'src/app/pages/EmailLogsPage.tsx',
  'src/app/pages/OfflineSettingsPage.tsx',
  'src/app/pages/TermosPage.tsx',
  'src/app/pages/DPOContactPage.tsx',
  'src/app/pages/EmpresasLandingPage.tsx',
  'src/app/features/business-landing/pages/EmpresasLandingLayout.tsx',
  'src/app/pages/TerritoryEntryPage.tsx',
  'src/app/pages/TerritoryEntryPage.css',
  'src/app/pages/ComoFuncionaPage.tsx',
  'src/app/pages/ComoFuncionaPage.css',
  'src/app/components/navigation/PublicBrandHeader.tsx',
  'src/app/pages/TerritoryPortalPage.tsx',
  'src/app/pages/TerritoryPortalPage.css',
  'src/core/maps/pages/MapaTerritorialExplorer.css',
  'src/app/pages/MapaPage.tsx',
  'src/app/pages/BuscaPage.tsx',
  'src/app/pages/BuscarPage.tsx',
  'src/app/pages/NearbyPage.tsx',
  'src/core/nearby/pages/NearbyPage.tsx',
  'src/core/nearby/components/NearbyMiniMap.tsx',
  'src/core/nearby/components/NearbyBusinessCta.tsx',
  'src/core/nearby/components/NearbyQuickRoutes.tsx',
  'src/core/business/pages/CategoryBusinessPage.tsx',
  'src/app/features/business-landing/utils/landing.constants.ts',
  'src/core/maps/components/v3/MapLibreAdapterRuntime.tsx',
  'src/core/business/config/categoryFilters.ts',
  'src/modules/business/pages/CriarEmpresaPage.tsx',
  'src/modules/business/pages/CriarEmpresaPage.css',
  'src/modules/business/company/pages/EmpresaDetailLayout.tsx',
  'src/modules/business/company/pages/TerritoryBusinessDetail.tsx',
  'src/modules/business/dashboard/pages/BusinessDashboardShellPage.tsx',
  'src/modules/business/dashboard/pages/BusinessDashboardNav.css',
  'src/modules/business/dashboard/components/BusinessDashboardNavigation.tsx',
  'src/modules/business/dashboard/components/BusinessManagementIdentity.tsx',
  'src/modules/business/dashboard/components/BusinessManagementIdentity.css',
  'src/modules/business/dashboard/presentation/businessStatusPresentation.ts',
  'src/modules/business/dashboard/pages/BusinessOverviewPage.tsx',
  'src/modules/business/pages/EditarEmpresaPage.tsx',
  'src/modules/business/pages/EditarEmpresaPage.css',
  'src/modules/business/dashboard/pages/BusinessPhotosPage.tsx',
  'src/modules/business/dashboard/pages/BusinessPhotosPage.css',
  'src/modules/business/dashboard/pages/BusinessOpeningHoursPage.tsx',
  'src/modules/business/dashboard/pages/BusinessOpeningHoursPage.css',
  'src/modules/business/dashboard/pages/BusinessLocationPage.tsx',
  'src/modules/business/dashboard/pages/BusinessLocationPage.css',
  'src/modules/business/dashboard/pages/BusinessCatalogPage.tsx',
  'src/modules/business/dashboard/pages/BusinessCatalogPage.css',
  'src/modules/business/dashboard/pages/BusinessDetailsPage.tsx',
  'src/modules/business/dashboard/pages/BusinessSettingsPage.tsx',
  'src/modules/business/dashboard/pages/BusinessAnalyticsPage.tsx',
  'src/modules/business/dashboard/pages/BusinessPlansPage.tsx',
  'src/modules/business/dashboard/pages/BusinessPremiumSitePage.tsx',
  'src/modules/business/dashboard/pages/BusinessAdsPage.tsx',
  'src/modules/business/dashboard/components/BusinessSettingsRiskAction.tsx',
  'src/styles/theme.ts',
] as const;

const BUSINESS_SEMANTIC_TOKEN_FILES = [
  'src/app/pages/EmpresasLandingPage.tsx',
  'src/core/business/constants/serviceModes.ts',
  'src/core/business/constants/paymentMethods.ts',
  'src/core/business/constants/facilities.ts',
  'src/core/business/components/settings/SocialMediaEditor.tsx',
  'src/core/business/components/settings/AddressEditor.tsx',
  'src/core/business/components/settings/FacilitiesSelector.tsx',
  'src/core/business/components/settings/PaymentMethodsSelector.tsx',
  'src/core/business/components/settings/ServiceModesSelector.tsx',
  'src/core/business/components/settings/OpeningHoursEditor.css',
  'src/core/business/components/settings/BusinessImageUploader.tsx',
  'src/core/business/components/settings/SpecialtiesEditor.tsx',
  'src/modules/business/dashboard/components/BusinessManagementIdentity.css',
  'src/modules/business/dashboard/pages/BusinessDashboardNav.css',
  'src/modules/business/dashboard/pages/BusinessPhotosPage.css',
  'src/modules/business/dashboard/pages/BusinessOpeningHoursPage.css',
  'src/modules/business/dashboard/pages/BusinessLocationPage.css',
  'src/modules/business/dashboard/pages/BusinessCatalogPage.css',
  'src/modules/business/pages/EditarEmpresaPage.css',
  'src/modules/business/pages/CriarEmpresaPage.css',
  'src/modules/business/dashboard/presentation/businessStatusPresentation.ts',
  'src/modules/business/dashboard/pages/BusinessOverviewPage.tsx',
  'src/modules/business/dashboard/pages/BusinessCatalogPage.tsx',
  'src/modules/business/dashboard/pages/BusinessDetailsPage.tsx',
  'src/modules/business/dashboard/pages/BusinessSettingsPage.tsx',
] as const;

const PALETTE_PREFIX =
  "(?:text|bg|border|ring|outline|fill|stroke|divide|from|via|to|placeholder|caret|accent|decoration|shadow|ring-offset|border-[xytrblse]|divide-[xy])";
const SHADE = "(?:\\d{2,3}|\\[\\d+\\])";
const OPACITY = "(?:\\/(?:\\d{1,3}|\\[[^\\]]+\\]))?";
const paletteRe = (colors: string) =>
  new RegExp(`\\b${PALETTE_PREFIX}-(?:${colors})-${SHADE}${OPACITY}!?(?![-\\w])`);

const LEGACY_BUSINESS_PALETTE_RE = paletteRe(
  "emerald|green|amber|sky|blue|cyan|purple|pink|indigo",
);
const LEGACY_BUSINESS_PRIMITIVE_RE =
  /var\(\s*--(?:primary|primary-foreground|secondary|secondary-foreground|card|border|foreground|muted|muted-foreground)\s*(?:,[^)]*)?\)/i;
const LEGACY_BUSINESS_GENERIC_UTILITY_RE = new RegExp(
  `\\b${PALETTE_PREFIX}-(?:primary|secondary|border)${OPACITY}!?(?![-\\w])`,
);

const LEGACY_FONT_RE =
  /\b(?:DM[\s_-]*Sans|Space[\s_-]*Grotesk|Manrope|Bricolage[\s_-]*Grotesque)\b/i;
// Cor crua: hex válido (3/4/6/8), função de cor com argumento numérico
// (hsl(var(--token)) é semântico e passa), color-mix com cor crua e
// cor nomeada em propriedade de cor.
const RAW_RUNTIME_COLOR_RE =
  /(?:#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\s*\(\s*[\d.]|\bcolor-mix\s*\([^)]*(?:#|\b(?:rgba?|hsla?)\s*\(\s*[\d.]|\b(?:red|blue|green|white|black|orange|purple|pink|yellow|brown|cyan|magenta|teal|navy|gold|crimson|violet|indigo)\b)|(?:^|[;{,\s"'])(?:color|background-color|border-color|outline-color|text-decoration-color|fill|stroke|backgroundColor|borderColor|outlineColor)\s*:\s*['"]?(?:red|blue|green|white|black|gray|grey|orange|purple|pink|yellow|brown|cyan|magenta|lime|teal|navy|maroon|olive|aqua|fuchsia|silver|gold|beige|ivory|coral|salmon|khaki|lavender|turquoise|violet|indigo|crimson)\b)/;
const NON_SEMANTIC_STATUS_COLOR_RE = paletteRe(
  "blue|cyan|teal|emerald|green|lime|rose|red|amber|yellow|slate|gray|zinc|neutral|stone|indigo|violet|purple|pink|orange|sky",
);
const BUSINESS_DIRECT_BRAND_PRIMITIVE_RE = /var\(\s*--brand-[a-z0-9-]+\s*(?:,[^)]*)?\)/i;
const BUSINESS_EXTRABOLD_RE =
  /(?:font-weight\s*:\s*(?:800|900|1000)\b|fontWeight\s*:\s*['"]?(?:800|900|1000)\b|\bfont-(?:extrabold|black)\b|\bfont-\[(?:800|900|1000)\]\b)/;
const DIRECT_RUNTIME_FONT_RE =
  /(?:font-family|fontFamily)\s*:\s*['"]?\s*(?!var\(|Plus Jakarta Sans)['"]?[A-Za-z][\w -]*['"]?\s*(?:,|;|\})/;
const ACTIVE_VISUAL_COMPOSITION_FILES = [
  'src/app/routes/sections/AppLayoutRoutes.tsx',
  'src/app/components/AppLayoutSidebar.tsx',
] as const;
const ACTIVE_LAZY_IMPORTS_FILE = 'src/app/routes/activeLazyImports.ts';
const CSS_FONT_WEIGHT_RE = /(?:font-weight|fontWeight)\s*:\s*['"]?(\d{2,4})\b/g;
const ARBITRARY_TAILWIND_WEIGHT_RE = /font-\[(\d{2,4})\]/g;
const NAMED_WEIGHT_RE = /\bfont-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)\b/g;
const NAMED_WEIGHTS: Record<string, string> = { thin: '100', extralight: '200', light: '300', normal: '400', medium: '500', semibold: '600', bold: '700', extrabold: '800', black: '900' };
const APPROVED_FONT_WEIGHTS = new Set(['400', '500', '600', '700', '800']);

const EMAIL_BRAND_HEX = new Set([
  '#123E3D',
  '#F3CB4C',
  '#FAFBF7',
  '#203534',
  '#61736C',
  '#FFFFFF',
  '#D6DFDA',
  '#F6F8F3',
]);

// Normalização fail-closed: comentário não satisfaz token nem esconde
// violação; escape unicode/hex e concatenação de literais são resolvidos
// antes de qualquer regex (grafia equivalente não escapa).
function stripComments(content: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < content.length; i += 1) {
    const ch = content[i];
    const next = content[i + 1] ?? "";
    if (quote) {
      out += ch;
      if (ch === "\\") { out += next; i += 1; }
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; out += ch; continue; }
    if (ch === "/" && next === "*") {
      const end = content.indexOf("*/", i + 2);
      const stop = end === -1 ? content.length : end + 2;
      out += content.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
      continue;
    }
    if (ch === "<" && content.startsWith("<!--", i)) {
      const end = content.indexOf("-->", i + 4);
      const stop = end === -1 ? content.length : end + 3;
      out += content.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
      continue;
    }
    if (ch === "/" && next === "/" && !out.trimEnd().endsWith(":")) {
      const end = content.indexOf("\n", i);
      const stop = end === -1 ? content.length : end;
      out += " ".repeat(stop - i);
      i = stop - 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function normalize(content: string): string {
  let out = stripComments(content)
    .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
  const concat =
    /(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*\+\s*(['"`])((?:\\.|(?!\3)[^\\])*)\3/g;
  for (let prev = ""; prev !== out; ) {
    prev = out;
    out = out
      .replace(concat, "$1$2$4$1")
      .replace(/\$\{\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*\}/g, "$2");
  }
  return out;
}

function readRequired(relative: string, violations: string[]): string {
  const absolute = path.join(ROOT, relative);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    violations.push(`${relative}: required visual identity owner/consumer is missing.`);
    return "";
  }
  // Symlink/não-regular não é o arquivo canônico: erro ≠ vazio.
  if (stat.isSymbolicLink() || !stat.isFile()) {
    violations.push(`${relative}: required visual identity file is not a regular file.`);
    return "";
  }
  try {
    return normalize(fs.readFileSync(absolute, "utf8"));
  } catch (error) {
    violations.push(`${relative}: unreadable (${(error as Error).message}).`);
    return "";
  }
}

function validateRegistry(
  name: string,
  entries: readonly string[],
  violations: string[],
): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry)) violations.push(`${name}: duplicate entry ${entry}.`);
    seen.add(entry);
    if (
      entry.startsWith("/") ||
      entry.includes("\\") ||
      entry.split("/").includes("..") ||
      entry !== path.posix.normalize(entry)
    ) {
      violations.push(`${name}: non-canonical path ${entry}.`);
    }
  }
  if (entries.length === 0) violations.push(`${name}: registry is empty.`);
}

// Token canônico tem de ser declaração real (não comentário) exatamente
// uma vez fora de .dark, com o valor canônico: override posterior com
// outro valor não passa só porque a string canônica existe no arquivo.
function validateBrandDeclarations(indexCss: string, violations: string[]): void {
  let outsideDark = indexCss;
  const dark = /\.dark\s*\{/.exec(indexCss);
  if (dark) {
    let depth = 0;
    let i = dark.index + dark[0].length - 1;
    for (; i < indexCss.length; i += 1) {
      if (indexCss[i] === "{") depth += 1;
      else if (indexCss[i] === "}" && (depth -= 1) === 0) break;
    }
    outsideDark =
      indexCss.slice(0, dark.index) + " " + indexCss.slice(Math.min(i + 1, indexCss.length));
  }
  for (const token of CANONICAL_BRAND_TOKENS) {
    const prop = token.slice(0, token.indexOf(":"));
    const decls = [...outsideDark.matchAll(new RegExp(`${prop}\\s*:\\s*([^;]+);`, "g"))];
    if (decls.length !== 1 || `${prop}: ${decls[0][1].trim()};` !== token) {
      violations.push(
        `src/index.css: canonical brand declaration ${token} must appear exactly once outside .dark with the canonical value (found ${decls.length}).`,
      );
    }
  }
}

const RESOLVE_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js", ".mts", ".cts", ".mjs", ".cjs", ".css"];

function resolveActiveImport(
  specifier: string,
  violations: string[],
): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = path.join(ROOT, "src", specifier.slice(2));
  else if (specifier.startsWith("./") || specifier.startsWith("../")) {
    base = path.resolve(ROOT, path.dirname(ACTIVE_LAZY_IMPORTS_FILE), specifier);
  } else {
    violations.push(
      `${ACTIVE_LAZY_IMPORTS_FILE}: active lazy import ${specifier} is not a local @/ or relative specifier.`,
    );
    return null;
  }
  const clean = base.replace(/\.(?:tsx?|jsx?|mts|cts|mjs|cjs|css)$/, "");
  const candidates = [
    base,
    ...RESOLVE_EXTENSIONS.map((ext) => `${clean}${ext}`),
    ...RESOLVE_EXTENSIONS.map((ext) => path.join(clean, `index${ext}`)),
  ];
  const resolved = candidates.find((candidate) => {
    try {
      const stat = fs.lstatSync(candidate);
      return stat.isFile() && !stat.isSymbolicLink();
    } catch {
      return false;
    }
  });
  if (!resolved) {
    violations.push(
      `${ACTIVE_LAZY_IMPORTS_FILE}: active lazy import ${specifier} could not be resolved by the visual SSOT gate.`,
    );
    return null;
  }
  const relative = path.relative(ROOT, resolved).split(path.sep).join("/");
  if (relative.startsWith("../")) {
    violations.push(
      `${ACTIVE_LAZY_IMPORTS_FILE}: active lazy import ${specifier} escapes the repository root.`,
    );
    return null;
  }
  return relative;
}

function getActiveVisualRootFiles(violations: string[]): string[] {
  const source = readRequired(ACTIVE_LAZY_IMPORTS_FILE, violations);
  const roots = new Set<string>(ACTIVE_VISUAL_COMPOSITION_FILES);
  // Todo import() tem de ser literal local resolvível: template já
  // normalizado, relativo incluído, não-literal reprova (não some do grafo).
  for (const match of source.matchAll(/\bimport\s*\(\s*([^)]*?)\)/g)) {
    const arg = match[1].trim();
    const literal = /^(['"`])([^'"`]+)\1$/.exec(arg);
    if (!literal) {
      violations.push(
        `${ACTIVE_LAZY_IMPORTS_FILE}: non-literal active lazy import (${arg.slice(0, 60)}) cannot be audited by the visual SSOT gate.`,
      );
      continue;
    }
    const resolved = resolveActiveImport(literal[2], violations);
    if (resolved) roots.add(resolved);
  }
  if (roots.size <= ACTIVE_VISUAL_COMPOSITION_FILES.length) {
    violations.push(`${ACTIVE_LAZY_IMPORTS_FILE}: no active lazy import roots discovered.`);
  }
  return [...roots].sort();
}

function findHexColors(content: string): string[] {
  return Array.from(
    content.matchAll(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g),
    (match) => match[0],
  );
}

function isCanonicalEmailHex(color: string): boolean {
  const hex = color.slice(1).toUpperCase();
  const expanded =
    hex.length === 3 || hex.length === 4
      ? hex.slice(0, 3).split("").map((c) => c + c).join("")
      : hex.slice(0, 6);
  return EMAIL_BRAND_HEX.has(`#${expanded}`);
}

function requireIncludes(
  relative: string,
  content: string,
  expected: readonly string[],
  violations: string[],
): void {
  for (const token of expected) {
    if (!content.includes(token)) {
      violations.push(`${relative}: canonical visual SSOT token missing: ${token}`);
    }
  }
}

function validateApprovedFontWeights(
  relative: string,
  content: string,
  violations: string[],
): void {
  const weights: string[] = [];
  for (const regex of [CSS_FONT_WEIGHT_RE, ARBITRARY_TAILWIND_WEIGHT_RE]) {
    regex.lastIndex = 0;
    for (const match of content.matchAll(regex)) weights.push(match[1]);
  }
  NAMED_WEIGHT_RE.lastIndex = 0;
  for (const match of content.matchAll(NAMED_WEIGHT_RE)) {
    weights.push(NAMED_WEIGHTS[match[1]]);
  }
  for (const match of content.matchAll(
    /font-variation-settings\s*:\s*["']wght["']\s+(\d{2,4})/g,
  )) {
    weights.push(match[1]);
  }
  for (const weight of weights) {
    if (!APPROVED_FONT_WEIGHTS.has(weight)) {
      violations.push(
        `${relative}: unsupported font weight ${weight}; approved loaded weights are 400, 500, 600, 700 and 800.`,
      );
    }
  }
}

function main(): void {
  const violations: string[] = [];
  try {
    if (!fs.statSync(ROOT).isDirectory()) throw new Error("not a directory");
  } catch {
    console.error(`Visual identity SSOT root is not a readable directory: ${ROOT}`);
    process.exit(1);
  }
  validateRegistry('MIGRATED_RUNTIME_FILES', MIGRATED_RUNTIME_FILES, violations);
  validateRegistry('BUSINESS_SEMANTIC_TOKEN_FILES', BUSINESS_SEMANTIC_TOKEN_FILES, violations);

  const indexCss = readRequired('src/index.css', violations);
  validateBrandDeclarations(indexCss, violations);
  requireIncludes(
    'src/index.css',
    indexCss,
    [
      '--font-sans: "Plus Jakarta Sans", Arial, Helvetica, sans-serif;',
      '--font-heading: var(--font-sans);',
      '--territory-raised: var(--territory-surface-raised);',
    ],
    violations,
  );

  const tailwind = readRequired('tailwind.config.ts', violations);
  requireIncludes(
    'tailwind.config.ts',
    tailwind,
    [
      'sans: ["var(--font-sans)"]',
      'display: ["var(--font-heading)"]',
      'heading: ["var(--font-heading)"]',
    ],
    violations,
  );
  if (tailwind.includes('ACHEGUE_SE_FONT_FAMILY') || tailwind.includes('addBase')) {
    violations.push(
      'tailwind.config.ts: typography primitives must be consumed from src/index.css, not re-declared by a Tailwind plugin.',
    );
  }

  const indexHtml = readRequired('index.html', violations);
  requireIncludes(
    'index.html',
    indexHtml,
    [
      'class="light" data-theme-storage-key="acheguese-theme"',
      '<script src="/theme-init.js" data-theme-bootstrap></script>',
      'family=Plus+Jakarta+Sans:wght@400;500;600;700;800',
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#123E3D"',
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0E1F1E"',
    ],
    violations,
  );
  if (LEGACY_FONT_RE.test(indexHtml)) {
    violations.push('index.html: legacy font family found in the global font loader.');
  }

  const themeBootstrap = readRequired('public/theme-init.js', violations);
  requireIncludes(
    'public/theme-init.js',
    themeBootstrap,
    [
      'root.dataset.themeStorageKey',
      'window.localStorage.getItem(storageKey)',
      'root.classList.toggle("dark", isDark)',
      'root.classList.toggle("light", !isDark)',
    ],
    violations,
  );

  const themeHook = readRequired('src/shared/hooks/useTheme.ts', violations);
  requireIncludes(
    'src/shared/hooks/useTheme.ts',
    themeHook,
    [
      'document.documentElement.dataset.themeStorageKey',
      'useLayoutEffect',
      'root.classList.toggle("light", theme === "light")',
      'root.classList.toggle("dark", theme === "dark")',
    ],
    violations,
  );

  const accessibility = readRequired('src/styles/accessibility-core.css', violations);
  requireIncludes(
    'src/styles/accessibility-core.css',
    accessibility,
    [
      '.accessibility-high-contrast',
      '--success:',
      '--warning:',
      '--info:',
      '--ring:',
      '--territory-raised: var(--territory-surface-raised);',
      '--territory-selection:',
      ':focus-visible',
      '.accessibility-font-large',
      '.accessibility-font-extra-large',
    ],
    violations,
  );

  for (const relative of BUSINESS_SEMANTIC_TOKEN_FILES) {
    const content = readRequired(relative, violations);
    if (LEGACY_BUSINESS_PALETTE_RE.test(content)) {
      violations.push(
        `${relative}: raw Tailwind palette color found in active Business management; use territory/business semantic tokens.`,
      );
    }
    if (LEGACY_BUSINESS_GENERIC_UTILITY_RE.test(content)) {
      violations.push(
        `${relative}: generic primary/secondary/border utility found in active Business management; consume territory/business tokens.`,
      );
    }
    if (LEGACY_BUSINESS_PRIMITIVE_RE.test(content)) {
      violations.push(
        `${relative}: generic visual primitive found; consume territory/business semantic tokens instead.`,
      );
    }
  }

  for (const relative of getActiveVisualRootFiles(violations)) {
    const content = readRequired(relative, violations);
    if (RAW_RUNTIME_COLOR_RE.test(content)) {
      violations.push(
        `${relative}: raw runtime color found in an active MVP visual root; use the global semantic SSOT instead.`,
      );
    }
    if (LEGACY_FONT_RE.test(content)) {
      violations.push(
        `${relative}: legacy font found in an active MVP visual root; use the canonical Plus Jakarta Sans SSOT.`,
      );
    }
    validateApprovedFontWeights(relative, content, violations);
  }

  for (const relative of MIGRATED_RUNTIME_FILES) {
    const content = readRequired(relative, violations);
    const isBusinessManagementSurface =
      relative.startsWith('src/modules/business/dashboard/') ||
      relative === 'src/modules/central/pages/CentralEmpresasPage.tsx' ||
      relative === 'src/modules/central/pages/CentralEmpresasPage.css' ||
      relative === 'src/core/profiles/components/hub/BusinessModulesSection.tsx' ||
      relative === 'src/modules/business/pages/EditarEmpresaPage.tsx' ||
      relative === 'src/modules/business/pages/EditarEmpresaPage.css' ||
      relative === 'src/modules/business/pages/CriarEmpresaPage.tsx' ||
      relative === 'src/modules/business/pages/CriarEmpresaPage.css';
    if (RAW_RUNTIME_COLOR_RE.test(content)) {
      violations.push(
        `${relative}: raw runtime color found after SSOT migration; use semantic CSS/Tailwind tokens.`,
      );
    }
    if (LEGACY_FONT_RE.test(content)) {
      violations.push(`${relative}: legacy font found after Plus Jakarta Sans migration.`);
    }
    if (NON_SEMANTIC_STATUS_COLOR_RE.test(content)) {
      violations.push(
        `${relative}: non-semantic status color found; use success, warning, destructive, info or muted tokens.`,
      );
    }
    if (
      relative === 'src/core/maps/components/v3/MapLibreAdapterRuntime.tsx' &&
      DIRECT_RUNTIME_FONT_RE.test(content)
    ) {
      violations.push(
        `${relative}: direct font stack found in MapLibre runtime; use the canonical --font-sans token.`,
      );
    }
    if (isBusinessManagementSurface && BUSINESS_DIRECT_BRAND_PRIMITIVE_RE.test(content)) {
      violations.push(
        `${relative}: direct brand primitive found in Business management; consume semantic tokens or shared design-system components instead.`,
      );
    }
    if (isBusinessManagementSurface && BUSINESS_EXTRABOLD_RE.test(content)) {
      violations.push(
        `${relative}: 800/extrabold typography found in Business management; reserve 800 for approved display/wordmark usage and use 600/700 for UI hierarchy.`,
      );
    }
    validateApprovedFontWeights(relative, content, violations);
  }

  const authEmail = readRequired('supabase/templates/confirmation.html', violations);
  requireIncludes(
    'supabase/templates/confirmation.html',
    authEmail,
    [
      "font-family:'Plus Jakarta Sans', Arial, Helvetica, sans-serif",
      '{{ .ConfirmationURL }}',
      '#123E3D',
      '#F3CB4C',
      '#FAFBF7',
      '#203534',
      '#61736C',
    ],
    violations,
  );
  for (const color of findHexColors(authEmail)) {
    if (!isCanonicalEmailHex(color)) {
      violations.push(
        `supabase/templates/confirmation.html: non-canonical email color ${color}.`,
      );
    }
  }

  if (/\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\s*\(\s*[\d.]/.test(authEmail)) {
    violations.push(
      'supabase/templates/confirmation.html: raw color function found; use the canonical brand hex palette.',
    );
  }

  const emailService = readRequired(
    'src/core/notifications/services/EmailService.ts',
    violations,
  );
  requireIncludes(
    'src/core/notifications/services/EmailService.ts',
    emailService,
    [
      "const EMAIL_FONT_STACK = \"'Plus Jakarta Sans', Arial, Helvetica, sans-serif\";",
      "petroleum: '#123E3D'",
      "solar: '#F3CB4C'",
      "ivory: '#FAFBF7'",
      "text: '#203534'",
      "textSecondary: '#61736C'",
    ],
    violations,
  );
  for (const color of findHexColors(emailService)) {
    if (!isCanonicalEmailHex(color)) {
      violations.push(
        `src/core/notifications/services/EmailService.ts: non-canonical email color ${color}.`,
      );
    }
  }

  if (violations.length > 0) {
    console.error('Visual identity SSOT violations:\n');
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }

  console.log(
    'Visual identity SSOT valid: canonical brand primitives and typography are owned by src/index.css, active MVP visual roots are discovered from activeLazyImports and checked automatically, migrated runtime surfaces use semantic tokens and loaded font weights, and email projections stay synchronized with the brand palette.',
  );
}

main();