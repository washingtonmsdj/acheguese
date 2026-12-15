export const ANALYTICS_SESSION_STORAGE_KEY = "analytics_session_id";
export const EDUCATION_SESSION_STORAGE_KEY = "education_session_id";

/**
 * Remove identificadores first-party de analytics ao revogar consentimento.
 * Best-effort e idempotente: storage bloqueado num lado nao impede o outro
 * nem falha o salvamento (o gate ja suprime emissao sem consentimento).
 */
export function clearFirstPartyAnalyticsIdentifiers(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ANALYTICS_SESSION_STORAGE_KEY);
  } catch {
    // resíduo inerte até storage voltar
  }
  try {
    window.sessionStorage.removeItem(EDUCATION_SESSION_STORAGE_KEY);
  } catch {
    // idem
  }
}
