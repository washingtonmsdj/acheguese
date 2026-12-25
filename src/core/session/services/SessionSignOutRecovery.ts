import { ACTIVE_PROFILE_STORAGE_KEY } from "@/core/profiles/constants/activeProfileStorage";
import { CacheManager } from "@/core/session/cache/CacheManager";
import { SessionState } from "@/core/session/state/SessionState";
import { clearAllSearchHistory } from "@/core/search/services/searchHistoryStorage";
import { SessionService } from "./SessionService";
import { clearSensitiveLocalStateOnSignOut } from "@/shared/config/sensitiveLocalStorage";

/**
 * Reconciles the application session after AuthService finalizes a local
 * sign-out, regardless of whether Supabase completed normally or local cleanup
 * had to recover from an upstream failure/timeout.
 *
 * AuthService owns auth-cookie removal. This owner clears the in-memory
 * session/profile state that belongs to core/session, removes the persisted
 * active-profile pointer, wipes the sensitive local state registered in
 * shared/config/sensitiveLocalStorage (search history, saved delivery
 * address, precise geolocation cache) so it cannot leak to the next person
 * on this device, and re-arms the canonical auth listener so a later
 * sign-in in the same SPA lifetime is observed normally.
 */
export function recoverForcedLocalSignOut(): void {
  SessionService.cleanup();

  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(ACTIVE_PROFILE_STORAGE_KEY);
    }
  } catch {
    // Restricted browser storage must not prevent a safe in-memory sign-out.
  }

  clearSensitiveLocalStateOnSignOut();

  // Histórico de busca é dado pessoal do aparelho, sem dono no storage:
  // logout apaga todos os escopos para o próximo usuário não herdá-lo.
  clearAllSearchHistory();
  SessionState.clear();
  CacheManager.clearAll();
  SessionService.initialize();
}
