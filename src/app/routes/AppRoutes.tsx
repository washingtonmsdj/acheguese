/**
 * AppRoutes - arvore raiz de roteamento.
 *
 * Mantem apenas rotas sem layout e delega subarvores grandes por dominio.
 */

import { lazy } from "react";
import { Route, Routes } from "react-router-dom";
import { isProductModuleEnabled } from "@/app/config/lifecycleRegistry";
import { PRELAUNCH_LOCKDOWN_ENABLED } from "@/app/config/releaseMode";
import { AuthEntrySessionGate } from "@/app/routes/AuthEntrySessionGate";
import { renderNordesteRoutes } from "@/app/routes/sections/nordesteRoutes";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import {
  GASTRONOMY_PUBLIC_ROUTE_PARAMS,
  gastronomyPublicRoutes,
} from "@/core/verticals/gastronomy/routes/gastronomyPublicRoutes";
import {
  DATA_PROTECTION_CONTACT_PATH,
  PRIVACY_POLICY_PATH,
  TERMS_OF_SERVICE_PATH,
} from "@/shared/constants/legal";

const RootRouteEntry = lazy(() => import("@/app/routes/RootRouteEntry"));
const AppLayoutRoutes = lazy(() =>
  import("@/app/routes/sections/AppLayoutRoutes").then((module) => ({
    default: module.AppLayoutRoutes,
  })),
);
const QrResolverPage = lazy(() =>
  import("@/core/qr/pages/QrResolverPage").then((module) => ({
    default: module.QrResolverPage,
  })),
);
const StatusPage = lazy(() => import("@/app/pages/StatusPage"));
const NotFoundPage = lazy(() => import("@/app/pages/NotFound"));
const LoginPage = lazy(() => import("@/app/pages/LoginPage"));
const EmailChangeConfirmationPage = lazy(
  () => import("@/app/pages/EmailChangeConfirmationPage"),
);
const CadastroPage = lazy(
  () => import("@/app/features/onboarding/pages/CadastroPage"),
);
const CadastroPrimeiroAcessoPage = lazy(
  () => import("@/app/features/onboarding/pages/CadastroPrimeiroAcessoPage"),
);
const CadastroConfirmacaoPage = lazy(
  () => import("@/app/features/onboarding/pages/CadastroConfirmacaoPage"),
);
const AceiteTermosPage = lazy(
  () => import("@/app/features/onboarding/pages/AceiteTermosPage"),
);
const AboutPage = lazy(() => import("@/app/pages/AboutPage"));
const ComoFuncionaPage = lazy(() => import("@/app/pages/ComoFuncionaPage"));
const ContactPage = lazy(() => import("@/app/pages/ContactPage"));
const TermosPage = lazy(() => import("@/app/pages/TermosPage"));
const PrivacidadePage = lazy(() => import("@/app/pages/PrivacidadePage"));
const DPOContactPage = lazy(() => import("@/app/pages/DPOContactPage"));
const OnboardingPage = lazy(() => import("@/app/pages/OnboardingPage"));
const ResetPasswordPage = lazy(() => import("@/app/pages/ResetPasswordPage"));
const CentralRoutes = lazy(() =>
  import("./sections/CentralRoutes").then((module) => ({
    default: module.CentralRoutes,
  })),
);
const AdminRoutes = lazy(() =>
  import("./sections/AdminRoutes").then((module) => ({
    default: module.AdminRoutes,
  })),
);
// Telas de conta da gastronomia (favoritos/pedido do cliente). Lazy tambem
// o guard: AppRoutes e renderizado pelo shell publico, e importar
// ProtectedRoute/paginas estaticamente pesaria esse chunk. O mount mora na
// raiz (e nao em AppLayoutRoutes, cujo /* perderia para /gastronomia/:slug
// do portal) para o segmento estatico favoritos vencer o slug.
const ProtectedRoute = lazy(() =>
  import("@/core/routing/components/ProtectedRoute").then((module) => ({
    default: module.ProtectedRoute,
  })),
);
const MyFavoritesPage = lazy(
  () => import("@/modules/business/gastronomy/pages/MyFavoritesPage"),
);
const OrderDetailsPage = lazy(
  () => import("@/modules/business/gastronomy/pages/OrderDetailsPage"),
);

function LoginRoute() {
  return (
    <AuthEntrySessionGate>
      <LoginPage />
    </AuthEntrySessionGate>
  );
}

export function AppRoutes() {
  if (PRELAUNCH_LOCKDOWN_ENABLED) {
    return (
      <Routes>
        <Route path="/" element={<RootRouteEntry />} />
        <Route path={AUTH_PATHS.login} element={<LoginRoute />} />
        <Route
          path={AUTH_PATHS.emailChangeConfirmation}
          element={<EmailChangeConfirmationPage />}
        />
        <Route path={AUTH_PATHS.termsAcceptance} element={<AceiteTermosPage />} />
        <Route path={AUTH_PATHS.passwordReset} element={<ResetPasswordPage />} />
        <Route path="/admin/*" element={<AdminRoutes />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<RootRouteEntry />} />
      <Route path="/q/:token" element={<QrResolverPage />} />
      <Route path="/status" element={<StatusPage />} />

      <Route path={AUTH_PATHS.login} element={<LoginRoute />} />
      <Route
        path={AUTH_PATHS.emailChangeConfirmation}
        element={<EmailChangeConfirmationPage />}
      />
      <Route path={AUTH_PATHS.signup} element={<CadastroPage />} />
      <Route path={AUTH_PATHS.firstAccess} element={<CadastroPrimeiroAcessoPage />} />
      <Route
        path={AUTH_PATHS.signupConfirmation}
        element={<CadastroConfirmacaoPage />}
      />
      <Route path={AUTH_PATHS.termsAcceptance} element={<AceiteTermosPage />} />
      <Route path="/como-funciona" element={<ComoFuncionaPage />} />
      <Route path="/sobre" element={<AboutPage />} />
      <Route path="/contato" element={<ContactPage />} />
      <Route path={TERMS_OF_SERVICE_PATH} element={<TermosPage />} />
      <Route path={PRIVACY_POLICY_PATH} element={<PrivacidadePage />} />
      <Route path={DATA_PROTECTION_CONTACT_PATH} element={<DPOContactPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path={AUTH_PATHS.passwordReset} element={<ResetPasswordPage />} />

      <Route path="/central/*" element={<CentralRoutes />} />
      <Route path="/admin/*" element={<AdminRoutes />} />
      {isProductModuleEnabled("gastronomy") ? (
        <>
          <Route
            path={gastronomyPublicRoutes.favorites()}
            element={
              <ProtectedRoute>
                <MyFavoritesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path={gastronomyPublicRoutes.orderDetails(
              GASTRONOMY_PUBLIC_ROUTE_PARAMS.orderId,
            )}
            element={
              <ProtectedRoute>
                <OrderDetailsPage />
              </ProtectedRoute>
            }
          />
        </>
      ) : null}
      {renderNordesteRoutes()}
      <Route path="/*" element={<AppLayoutRoutes />} />
    </Routes>
  );
}
