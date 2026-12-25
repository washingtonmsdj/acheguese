#!/usr/bin/env tsx

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

const CANONICAL_BRAND_TOKENS = [
  '--territory-canvas: 0 0% 100%;',
  '--territory-ink: 222 28% 12%;',
  '--territory-muted: 220 10% 38%;',
  '--territory-brand: 224 100% 53%;',
  '--territory-canvas: 222 22% 8%;',
  '--territory-brand: 222 100% 74%;',
  '--on-brand:',
  '--territory-star:',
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
  'src/modules/mobility/components/GeolocationButton.tsx',
  'src/modules/mobility/components/NeighborRankingPanel.tsx',
  'src/modules/mobility/components/ShareRideButton.tsx',
  'src/core/mobility/components/StatusBadge.tsx',
  'src/modules/mobility/components/chat/ChatWindow.tsx',
  'src/modules/mobility/components/chat/MobilityChatList.tsx',
  'src/modules/mobility/components/driver/CancelRideDialog.tsx',
  'src/modules/mobility/components/driver/CompleteRideDialog.tsx',
  'src/modules/mobility/components/driver/DriverQuickActions.tsx',
  'src/modules/mobility/components/driver/DriverRealtimeStatus.tsx',
  'src/modules/mobility/components/driver/DriverStatsPanel.tsx',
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
  'src/modules/central/components/CentralBreadcrumbs.tsx',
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
  'src/app/pages/TermosPage.tsx',
  'src/app/pages/DPOContactPage.tsx',
  'src/app/pages/EmpresasLandingPage.tsx',
  'src/app/pages/ComoFuncionaPage.tsx',
  'src/app/pages/AboutPage.tsx',
  'src/app/pages/ContactPage.tsx',
  'src/app/pages/PrivacidadePage.tsx',
  'src/app/pages/NotFound.tsx',
  'src/app/components/public/PublicInfoPageShell.tsx',
  'src/app/components/public/PublicInfoPageShell.css',
  'src/app/components/navigation/AppPageHeader.tsx',
  'src/core/navigation/BottomNav.tsx',
  'src/shared/components/states/NoticePage.tsx',
  'src/shared/components/branding/NeighborhoodHill.css',
  'src/core/routing/components/PlaceListPage.tsx',
  'src/modules/profile/styles/accountPages.css',
  'src/core/residence/components/residence.css',
  'src/styles/subjects.css',
  'src/app/components/navigation/PublicBrandHeader.tsx',
  'src/app/pages/TerritoryPortalPage.tsx',
  'src/app/pages/TerritoryPortalPage.css',
  'src/core/maps/pages/MapaTerritorialExplorer.css',
  'src/app/pages/MapaPage.tsx',
  'src/app/pages/BuscaPage.tsx',
  'src/app/pages/NearbyPage.tsx',
  'src/core/nearby/pages/NearbyPage.tsx',
  'src/core/nearby/components/NearbyMiniMap.tsx',
  'src/core/nearby/components/NearbyBusinessCta.tsx',
  'src/core/business/pages/CategoryBusinessPage.tsx',
  'src/app/features/business-landing/utils/landing.constants.ts',
  'src/core/maps/components/v3/MapLibreAdapterRuntime.tsx',
  'src/core/business/config/categoryFilters.ts',
  'src/modules/business/pages/CriarEmpresaPage.tsx',
  'src/modules/business/pages/CriarEmpresaPage.css',
  'src/modules/business/company/pages/EmpresaDetailLayout.tsx',
  'src/modules/business/company/pages/TerritoryBusinessDetail.tsx',
  'src/modules/business/dashboard/pages/BusinessDashboardShellPage.tsx',
  'src/modules/business/styles/businessWorkspace.css',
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
  'src/modules/business/styles/businessWorkspace.css',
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

const LEGACY_BUSINESS_PALETTE_RE =
  /\b(?:text|bg|border|ring)-(?:emerald|green|amber|sky|blue|cyan|purple|pink|indigo)-\d+(?:\/\d+)?\b/;
const LEGACY_BUSINESS_PRIMITIVE_RE =
  /var\(--(?:primary|primary-foreground|secondary|secondary-foreground|card|border|foreground|muted|muted-foreground)\)/;
const LEGACY_BUSINESS_GENERIC_UTILITY_RE =
  /\b(?:text|bg|border|ring)-(?:primary|secondary|border)(?:\/(?:\[[^\]]+\]|\d+))?(?![-\w])/;

const LEGACY_FONT_RE = /(?:DM Sans|Space Grotesk|Manrope|Bricolage Grotesque|Plus[ +]Jakarta[ +]Sans)/;
const THIRD_PARTY_FONT_RE = /fonts\.(?:googleapis|gstatic)\.com/;
const RAW_RUNTIME_COLOR_RE = /(?:#[0-9a-fA-F]{3,8}\b|\brgba?\s*\()/;
const NON_SEMANTIC_STATUS_COLOR_RE = /\b(?:text|bg|border)-(?:blue|cyan|teal|emerald|green|lime|rose|red|amber|yellow|slate|gray)-\d{2,3}(?:\/\d+)?\b/;
const NON_SEMANTIC_PALETTE_COLOR_RE = /\b(?:text|bg|border|from|via|to)-(?:orange|emerald|green|lime|rose|red|pink|sky|cyan|violet|purple|amber|yellow|teal|blue)-\d{2,3}(?:\/\d+)?\b/;
const BUSINESS_DIRECT_BRAND_PRIMITIVE_RE = /var\(--brand-[a-z0-9-]+\)/;
const BUSINESS_EXTRABOLD_RE = /(?:font-weight\s*:\s*800\b|\bfont-extrabold\b|\bfont-\[800\]\b)/;
const DIRECT_RUNTIME_FONT_RE = /\b(?:Arial|Helvetica),?\s*(?:sans-serif)?\b/;
const SEMANTIC_STATUS_RUNTIME_FILES = new Set([
  'src/modules/profile/pages/ContaSegurancaPage.tsx',
  'src/app/pages/PrivacySettingsPage.tsx',
  'src/app/pages/EmailLogsPage.tsx',
  'src/app/pages/TermosPage.tsx',
  'src/app/pages/DPOContactPage.tsx',
]);
const ACTIVE_VISUAL_COMPOSITION_FILES = [
  'src/app/routes/sections/AppLayoutRoutes.tsx',
  'src/app/components/AppLayoutSidebar.tsx',
] as const;
const ACTIVE_LAZY_IMPORTS_FILE = 'src/app/routes/activeLazyImports.ts';
const CSS_FONT_WEIGHT_RE = /font-weight\s*:\s*(\d{3})\b/g;
const ARBITRARY_TAILWIND_WEIGHT_RE = /font-\[(\d{3})\]/g;
const APPROVED_FONT_WEIGHTS = new Set(['400', '500', '600', '700', '800']);

const EMAIL_BRAND_HEX = new Set([
  '#0F4FFF',
  '#A9C0FF',
  '#161B27',
  '#3D4451',
  '#575E6B',
  '#DEE1E7',
  '#FFFFFF',
]);
const AUTH_EMAIL_TEMPLATES = [
  'supabase/templates/confirmation.html',
  'supabase/templates/recovery.html',
  'supabase/templates/email-change.html',
] as const;

function readRequired(relative: string, violations: string[]): string {
  const absolute = path.join(ROOT, relative);
  if (!fs.existsSync(absolute)) {
    violations.push(`${relative}: required visual identity owner/consumer is missing.`);
    return '';
  }
  return fs.readFileSync(absolute, 'utf8');
}

function resolveActiveImport(specifier: string, violations: string[]): string | null {
  if (!specifier.startsWith('@/')) return null;
  const base = path.join(ROOT, 'src', specifier.slice(2));
  const candidates = [
    `${base}.tsx`,
    `${base}.ts`,
    path.join(base, 'index.tsx'),
    path.join(base, 'index.ts'),
  ];
  const resolved = candidates.find((candidate) => fs.existsSync(candidate));
  if (!resolved) {
    violations.push(
      `${ACTIVE_LAZY_IMPORTS_FILE}: active lazy import ${specifier} could not be resolved by the visual SSOT gate.`,
    );
    return null;
  }
  return path.relative(ROOT, resolved).split(path.sep).join('/');
}

function getActiveVisualRootFiles(violations: string[]): string[] {
  const source = readRequired(ACTIVE_LAZY_IMPORTS_FILE, violations);
  const roots = new Set<string>(ACTIVE_VISUAL_COMPOSITION_FILES);
  const importRe = /import\(["'](@\/[^"']+)["']\)/g;

  for (const match of source.matchAll(importRe)) {
    const resolved = resolveActiveImport(match[1], violations);
    if (resolved?.endsWith('.tsx')) roots.add(resolved);
  }

  return [...roots].sort();
}

function findHexColors(content: string): string[] {
  return Array.from(content.matchAll(/#[0-9a-fA-F]{6}\b/g), (match) => match[0]);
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
  for (const regex of [CSS_FONT_WEIGHT_RE, ARBITRARY_TAILWIND_WEIGHT_RE]) {
    regex.lastIndex = 0;
    for (const match of content.matchAll(regex)) {
      const weight = match[1];
      if (!APPROVED_FONT_WEIGHTS.has(weight)) {
        violations.push(
          `${relative}: unsupported font weight ${weight}; approved loaded weights are 400, 500, 600, 700 and 800.`,
        );
      }
    }
  }
}

function main(): void {
  const violations: string[] = [];

  const indexCss = readRequired('src/index.css', violations);
  requireIncludes('src/index.css', indexCss, CANONICAL_BRAND_TOKENS, violations);
  requireIncludes(
    'src/index.css',
    indexCss,
    [
      '--font-sans: "Figtree", Arial, Helvetica, sans-serif;',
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
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#FFFFFF"',
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#101319"',
    ],
    violations,
  );
  if (LEGACY_FONT_RE.test(indexHtml) || THIRD_PARTY_FONT_RE.test(indexHtml)) {
    violations.push('index.html: the identity font is self-hosted; remove the external font.');
  }
  readRequired('src/styles/fonts/figtree-latin.woff2', violations);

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

  const centralBreadcrumbs = readRequired(
    'src/modules/central/components/CentralBreadcrumbs.tsx',
    violations,
  );
  for (const legacyUtility of ['text-muted-foreground', 'text-foreground']) {
    if (centralBreadcrumbs.includes(legacyUtility)) {
      violations.push(
        `src/modules/central/components/CentralBreadcrumbs.tsx: ${legacyUtility} is a generic theme utility; consume territory text tokens instead.`,
      );
    }
  }
  requireIncludes(
    'src/modules/central/components/CentralBreadcrumbs.tsx',
    centralBreadcrumbs,
    ['text-territory-muted', 'text-territory-ink'],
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
    if (
      relative.endsWith('.css') &&
      LEGACY_BUSINESS_PRIMITIVE_RE.test(content)
    ) {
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
        `${relative}: legacy font found in an active MVP visual root; use the canonical Figtree SSOT.`,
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
      violations.push(`${relative}: legacy font found; the identity uses Figtree.`);
    }
    if (
      (isBusinessManagementSurface ||
        SEMANTIC_STATUS_RUNTIME_FILES.has(relative)) &&
      NON_SEMANTIC_STATUS_COLOR_RE.test(content)
    ) {
      violations.push(
        `${relative}: non-semantic status color found; use success, warning, destructive, info or muted tokens.`,
      );
    }
    if (
      (
        relative === 'src/core/business/pages/CategoryBusinessPage.tsx' ||
        relative === 'src/core/business/config/categoryFilters.ts' ||
        relative === 'src/app/features/business-landing/utils/landing.constants.ts'
      ) &&
      NON_SEMANTIC_PALETTE_COLOR_RE.test(content)
    ) {
      violations.push(
        `${relative}: direct Tailwind palette color found in Business category surface; use canonical semantic/territory tokens.`,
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

  for (const template of AUTH_EMAIL_TEMPLATES) {
    const authEmail = readRequired(template, violations);
    requireIncludes(
      template,
      authEmail,
      ['Figtree, Arial, Helvetica, sans-serif', '{{ .ConfirmationURL }}', '#0F4FFF', '#161B27'],
      violations,
    );
    for (const color of findHexColors(authEmail)) {
      if (!EMAIL_BRAND_HEX.has(color.toUpperCase())) {
        violations.push(`${template}: non-canonical email color ${color}.`);
      }
    }
  }

  const emailService = readRequired(
    'src/core/notifications/services/EmailService.ts',
    violations,
  );
  requireIncludes(
    'src/core/notifications/services/EmailService.ts',
    emailService,
    [
      "const EMAIL_FONT_STACK = 'Figtree, Arial, Helvetica, sans-serif';",
      "blue: '#0F4FFF'",
      "blueSoft: '#A9C0FF'",
      "ink: '#161B27'",
      "text: '#3D4451'",
      "muted: '#575E6B'",
    ],
    violations,
  );
  for (const color of findHexColors(emailService)) {
    if (!EMAIL_BRAND_HEX.has(color.toUpperCase())) {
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