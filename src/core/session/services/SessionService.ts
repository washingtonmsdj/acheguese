import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { logger } from '@/shared/utils/logger';
import { supabase } from "@/integrations/supabase";
import type { AuthChangeEvent, Session } from "@/integrations/supabase";
import { SessionState } from "../state/SessionState";
import { CacheManager } from "../cache/CacheManager";
import { SessionRpcService } from "./SessionRpcService";
import type { User, Profile, SessionData } from "../types";
import type { SessionRpcProfileRow } from "./SessionRpcService";
import { ACTIVE_PROFILE_STORAGE_KEY } from "@/core/profiles/constants/activeProfileStorage";
/**
 * Tipo para dados de perfil vindos do banco de dados
 * Usado para mapear resultados de queries e RPCs
 */
interface DbProfileRow {
  id: string;
  user_id: string;
  name: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  profile_type: string;
  city: string | null;
  neighborhood: string | null;
  state: string | null;
  street?: string | null;
  telefone: string | null;
  whatsapp: string | null;
  location_id: string | null;
  is_active: boolean;
  verified: boolean | null;
  created_at: string;
}

export class SessionService {
  private static readonly debugLogs =
    import.meta.env.DEV && import.meta.env.VITE_DEBUG_SESSION === "true";
  private static debug(...args: unknown[]): void {
    if (!SessionService.debugLogs || args.length === 0) return;
    const [message, ...context] = args;
    if (typeof message === "string") {
      logger.debug(message, context.length <= 1 ? context[0] : context);
      return;
    }
    logger.debug(String(message), context.length <= 1 ? context[0] : context);
  }

  private static initialized = false;
  private static loadVersion = 0;
  private static loadPromise: Promise<void> | null = null;
  private static authSubscription: { unsubscribe: () => void } | null = null;
  private static currentSession: Session | null = null;
  private static currentSessionPromise: Promise<Session | null> | null = null;
  private static authEventVersion = 0;
  private static profileSwitchQueue: Promise<void> = Promise.resolve();

  private static getStoredActiveProfileId(): string | null {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private static setStoredActiveProfileId(profileId: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, profileId);
    } catch {
      // localStorage may be unavailable in restricted browser modes.
    }
  }

  private static clearStoredActiveProfileId(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(ACTIVE_PROFILE_STORAGE_KEY);
    } catch {
      // localStorage may be unavailable in restricted browser modes.
    }
  }

  private static resolveActiveProfile(
    rpcActiveProfile: Profile | null,
    profiles: Profile[],
  ): Profile | null {
    const storedProfileId = SessionService.getStoredActiveProfileId();
    const storedProfile = storedProfileId
      ? profiles.find((profile) => profile.id === storedProfileId)
      : null;

    if (storedProfile) return storedProfile;

    const rpcProfile = rpcActiveProfile
      ? profiles.find((profile) => profile.id === rpcActiveProfile.id) ?? rpcActiveProfile
      : null;
    const fallbackProfile =
      rpcProfile ?? profiles.find((profile) => profile.profileType === "personal") ?? profiles[0] ?? null;

    if (fallbackProfile) {
      SessionService.setStoredActiveProfileId(fallbackProfile.id);
    } else {
      SessionService.clearStoredActiveProfileId();
    }

    return fallbackProfile;
  }

  // initPromise resolve após o INITIAL_SESSION ser processado
  private static initResolve: (() => void) | null = null;
  private static initError: Error | null = null;
  // Bootstrap pendente até a carga do evento Auth MAIS RECENTE liquidá-lo.
  // Um INITIAL_SESSION superado (ex.: TOKEN_REFRESHED antes da carga rodar)
  // é descartado como stale; quem liquida o init é a carga que o substituiu,
  // com o sucesso/erro dela — nunca um promise pendente para sempre.
  private static initPending = false;
  private static initPromise: Promise<void> = new Promise(
    (resolve) => { SessionService.initResolve = resolve; }
  );
  private static authEventQueue: Promise<void> = Promise.resolve();

  // ── cancelPendingLoads ─────────────────────────────────────────────────────
  private static cancelPendingLoads(): void {
    SessionService.loadVersion++;
  }

  private static ownsSession(session: Session): boolean {
    const current = SessionService.currentSession;
    return Boolean(
      current &&
        current.user.id === session.user.id &&
        current.access_token === session.access_token,
    );
  }

  private static assertSessionOwnership(
    session: Session,
    eventVersion: number,
  ): void {
    if (
      eventVersion !== SessionService.authEventVersion ||
      !SessionService.ownsSession(session)
    ) {
      throw new Error("A sessão mudou durante a operação. Tente novamente.");
    }
  }

  private static resetInitPromise(): void {
    SessionService.initError = null;
    SessionService.initPromise = new Promise((resolve) => {
      SessionService.initResolve = resolve;
    });
  }

  private static resolveInit(): void {
    SessionService.initResolve?.();
    SessionService.initResolve = null;
  }

  private static settleInit(error: Error | null): void {
    if (!SessionService.initPending) return;
    SessionService.initPending = false;
    SessionService.initError = error;
    SessionService.resolveInit();
  }

  // ── cleanup ────────────────────────────────────────────────────────────────
  /**
   * Limpa a subscription do auth listener.
   * Deve ser chamado quando o componente é desmontado.
   */
  static cleanup(): void {
    if (SessionService.authSubscription) {
      SessionService.authSubscription.unsubscribe();
      SessionService.authSubscription = null;
    }
    SessionService.authEventVersion++;
    SessionService.cancelPendingLoads();
    SessionService.authEventQueue = Promise.resolve();
    SessionService.profileSwitchQueue = Promise.resolve();
    SessionService.currentSession = null;
    SessionService.currentSessionPromise = null;
    SessionService.initialized = false;
    SessionService.initPending = false;
    SessionService.resetInitPromise();
  }

  static onAuthStateChange(
    listener: (event: AuthChangeEvent, session: Session | null) => void,
  ): () => void {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(listener);

    return () => subscription.unsubscribe();
  }

  // ── initialize ─────────────────────────────────────────────────────────────
  /**
   * Registra onAuthStateChange — única fonte de verdade para estado de auth.
   *
   * Ordem de eventos do Supabase SDK na inicialização com sessão existente:
   *   1. SIGNED_IN  (token refresh, se o token estava expirado)
   *   2. INITIAL_SESSION (sessão atual após inicialização completa)
   *
   * Estratégia:
   *   - SIGNED_IN / TOKEN_REFRESHED / USER_UPDATED: carrega perfis, mas NÃO
   *     resolve o initPromise (pode ser um evento intermediário).
   *   - INITIAL_SESSION: carrega perfis E resolve o initPromise.
   *   - SIGNED_OUT: limpa estado e resolve o initPromise.
   */
  static initialize(): void {
    if (SessionService.initialized) return;
    SessionService.resetInitPromise();
    SessionService.initPending = true;
    SessionService.initialized = true;

    // Armazena a subscription do Supabase para cleanup.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      const eventVersion = ++SessionService.authEventVersion;
      SessionService.currentSession = session;
      SessionService.debug(
        `[SessionService] onAuthStateChange: ${event}`,
        session ? `user=${session.user.id}` : "no session",
      );

      if (event === "SIGNED_OUT") {
        SessionService.cancelPendingLoads();
        SessionService.currentSessionPromise = null;
        SessionService.clearStoredActiveProfileId();
        SessionState.clear();
        CacheManager.clearAll();
        SessionService.settleInit(null);
        return;
      }

      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED" ||
        // Durante o bootstrap, qualquer evento com sessão (ex.:
        // PASSWORD_RECOVERY) é a autoridade mais recente: sua carga liquida
        // o init em vez de deixá-lo pendente atrás de um INITIAL stale.
        SessionService.initPending
      ) {
        // Um evento Auth mais novo invalida tanto resultados de perfil em voo
        // quanto tarefas de sessão ainda enfileiradas por um evento anterior.
        SessionService.cancelPendingLoads();

        if (session) {
          // Nunca executar carga de sessão dentro do callback do Supabase.
          // Encadeamos em fila assíncrona para sair do ciclo do lock interno do GoTrue.
          SessionService.authEventQueue = SessionService.authEventQueue
            .catch(() => undefined)
            .then(
              () =>
                new Promise<void>((resolve) => {
                  window.setTimeout(() => {
                    if (
                      eventVersion !== SessionService.authEventVersion ||
                      !SessionService.ownsSession(session)
                    ) {
                      resolve();
                      return;
                    }

                    SessionService.loadFromSession(session)
                      .then(() => {
                        if (
                          eventVersion === SessionService.authEventVersion &&
                          SessionService.ownsSession(session)
                        ) {
                          // Carga fresca do evento mais recente também
                          // reabilita um bootstrap que falhou antes.
                          SessionService.initError = null;
                          SessionService.settleInit(null);
                        }
                      })
                      .catch((error: unknown) => {
                        if (
                          eventVersion === SessionService.authEventVersion &&
                          SessionService.ownsSession(session)
                        ) {
                          SessionService.settleInit(
                            error instanceof Error
                              ? error
                              : new Error(String(error)),
                          );
                        }
                      })
                      .finally(resolve);
                  }, 0);
                }),
            );
        } else {
          SessionState.setState({ user: null, activeProfile: null, profiles: [] });
          // Evento mais recente sem sessão = não logado, libera o init.
          SessionService.settleInit(null);
        }
      }
    });

    // A subscription do Supabase é a autoridade de bootstrap. O provider tem
    // um timeout visual próprio, mas o promise canônico permanece pendente para
    // que um INITIAL_SESSION tardio ainda consiga publicar sucesso ou erro real.
    SessionService.authSubscription = subscription;
  }

  // ── loadFromSession ────────────────────────────────────────────────────────
  /**
   * Carrega uma projeção fresca a partir de uma sessão já conhecida.
   * O user vem direto da sessão; perfis privados sempre são relidos do owner.
   */
  private static async loadFromSession(session: Session): Promise<void> {
    if (!SessionService.ownsSession(session)) return;

    // Aguardar uma leitura anterior não transfere seu resultado/erro para esta
    // operação. Se ela falhar, a operação mais nova ainda tenta sua leitura
    // fresca, desde que a mesma sessão continue sendo dona.
    const activeLoad = SessionService.loadPromise;
    if (activeLoad) {
      try {
        await activeLoad;
      } catch (error) {
        SessionService.debug(
          "[SessionService] prior load failed; continuing with fresh load",
          error,
        );
      }
      if (!SessionService.ownsSession(session)) return;
    }

    if (!SessionService.ownsSession(session)) return;

    const loadPromise = SessionService.doLoad(session)
      .finally(() => {
        if (SessionService.loadPromise === loadPromise) {
          SessionService.loadPromise = null;
        }
      });
    SessionService.loadPromise = loadPromise;

    return loadPromise;
  }

  private static async doLoad(session: Session): Promise<void> {
    const version = ++SessionService.loadVersion;
    const u = session.user;

    const user: User = {
      id: u.id,
      email: u.email!,
      emailConfirmed: !!u.email_confirmed_at,
      createdAt: u.created_at,
    };

    const previousState = SessionState.getState();
    const preserveExistingProjection = previousState.user?.id === user.id;

    // Publica a identidade imediatamente, mas um refresh do mesmo usuário não
    // apaga perfis válidos antes da leitura fresca concluir. Uma falha de rede
    // permanece falha de refresh, não um falso estado "sem perfis".
    SessionState.setState({
      user,
      activeProfile: preserveExistingProjection ? previousState.activeProfile : null,
      profiles: preserveExistingProjection ? previousState.profiles : [],
    });

    SessionService.debug(`[SessionService] doLoad: fetching profiles user=${user.id}`);

    const [activeProfile, profiles] = await Promise.all([
      SessionService.getActiveProfile(user.id),
      SessionService.getUserProfiles(user.id),
    ]);

    // Descarta resultado se um load mais recente foi iniciado ou invalidado.
    if (version !== SessionService.loadVersion || !SessionService.ownsSession(session)) {
      SessionService.debug(
        `[SessionService] doLoad: discarding stale result (version ${version})`,
      );
      return;
    }

    const resolvedActiveProfile = SessionService.resolveActiveProfile(activeProfile, profiles);
    const sessionData: SessionData = { user, activeProfile: resolvedActiveProfile, profiles };
    SessionState.setState(sessionData);
    SessionService.debug(
      `[SessionService] doLoad: done user=${user.id} profiles=${profiles.length}`,
    );
  }

  private static async getCurrentSession(): Promise<Session | null> {
    if (SessionService.currentSession) return SessionService.currentSession;
    if (SessionService.currentSessionPromise) return SessionService.currentSessionPromise;

    const requestVersion = SessionService.authEventVersion;
    const sessionPromise = (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (requestVersion !== SessionService.authEventVersion) {
          return SessionService.currentSession;
        }
        // `getSession` sem sessão armazenada resolve com `error: null`; um
        // `error` aqui é falha real da autoridade (ex.: refresh do token
        // expirado falhou). Erro não é vazio: propagar para a operação falhar
        // fechada, sem fabricar logout nem sucesso de refresh/switch.
        if (error) throw error;
        SessionService.currentSession = data.session ?? null;
        if (!SessionService.currentSession) {
          // Autoridade afirmou "sem sessão": qualquer projeção publicada é
          // obsoleta e não pode continuar exibindo um usuário fantasma.
          SessionService.cancelPendingLoads();
          SessionService.clearStoredActiveProfileId();
          SessionState.clear();
          CacheManager.clearAll();
        }
        return SessionService.currentSession;
      } catch (error) {
        // Em dev (StrictMode/múltiplos listeners), o GoTrue pode disputar o lock
        // e lançar AbortError "Lock broken by another request with the 'steal' option."
        // Tratamos como condição transitória para evitar unhandled rejection.
        const message = extractErrorMessage(error);
        if (message.includes("Lock broken by another request")) {
          SessionService.debug("[SessionService] getCurrentSession lock contention recovered");
          return SessionService.currentSession ?? null;
        }
        throw error;
      }
    })();
    SessionService.currentSessionPromise = sessionPromise;

    try {
      return await sessionPromise;
    } finally {
      if (SessionService.currentSessionPromise === sessionPromise) {
        SessionService.currentSessionPromise = null;
      }
    }
  }

  /**
   * Retorna o usuário autenticado validado pelo servidor de Auth.
   * Leitores que dependem de claims/identidades do GoTrue devem passar por
   * este owner em vez de acessar supabase.auth diretamente.
   */
  static async getVerifiedAuthUser(): Promise<Session["user"] | null> {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    return data.user ?? null;
  }

  // ── getCurrentUser ─────────────────────────────────────────────────────────
  /**
   * Lê o usuário da sessão local (localStorage).
   * Usado por AuthService e leitores de identidade autenticada.
   *
   * Contrato: `null` significa somente "autoridade afirmou que não há
   * sessão" (deslogado confirmado). Falha ao ler/renovar a sessão propaga
   * como erro — nunca vira deslogado, senão mutações e telas de segurança
   * (MFA, Empresas, Conta) tratam indisponibilidade transitória como
   * logout/vazio. Chamador de UI que não pode bloquear deve capturar o
   * erro explicitamente no seu ponto de uso.
   */
  static async getCurrentUser(): Promise<User | null> {
    const cachedUser = SessionState.getState().user;
    if (cachedUser) return cachedUser;

    const session = await SessionService.getCurrentSession();
    if (!session?.user) return null;
    const u = session.user;
    return {
      id: u.id,
      email: u.email!,
      emailConfirmed: !!u.email_confirmed_at,
      createdAt: u.created_at,
    };
  }

  // ── getActiveProfile ───────────────────────────────────────────────────────
  static async getActiveProfile(userId: string): Promise<Profile | null> {
    const user = await SessionService.getCurrentUser();
    if (!user || user.id !== userId) return null;

    const row = await SessionRpcService.getActiveProfile();
    if (!row) return null;
    return SessionService.mapProfileFromDb(row);
  }

  // ── getUserProfiles ────────────────────────────────────────────────────────
  /**
   * Leitura estrita para hidratação de sessão. Diferente de queries genéricas
   * legadas, indisponibilidade do broker não equivale a uma lista vazia.
   */
  static async getUserProfiles(userId: string): Promise<Profile[]> {
    try {
      const { SessionProfileReader } = await import(
        "@/core/profiles/services/SessionProfileReader"
      );
      const profiles = await SessionProfileReader.getProfilesByUserId(userId);

      return profiles
        .filter((row) => row.is_active)
        .map((row) => SessionService.mapProfileFromDb(row as unknown as DbProfileRow));
    } catch (error) {
      logger.error('SessionService.getUserProfiles failed:', error);
      throw error;
    }
  }

  // ── switchProfile ──────────────────────────────────────────────────────────
  private static async performProfileSwitch(
    profileId: string,
    session: Session,
    eventVersion: number,
  ): Promise<void> {
    SessionService.assertSessionOwnership(session, eventVersion);

    const switched = await SessionRpcService.switchActiveProfile(profileId);
    if (!switched) throw new Error("Nao foi possivel alternar o perfil ativo");

    // O RPC pode terminar depois de logout, token refresh ou troca de conta.
    // Nunca publicar estado local de uma operação cuja sessão deixou de ser dona.
    SessionService.assertSessionOwnership(session, eventVersion);

    const currentState = SessionState.getState();
    const knownTargetProfile =
      currentState.user?.id === session.user.id
        ? currentState.profiles.find((profile) => profile.id === profileId) ?? null
        : null;

    SessionService.setStoredActiveProfileId(profileId);
    CacheManager.invalidateSession();

    if (knownTargetProfile) {
      SessionState.setState({ activeProfile: knownTargetProfile });
    }

    // O switch já foi confirmado pelo RPC. Falha de reidratação posterior não
    // deve transformar sucesso autoritativo em falso erro; preservamos a melhor
    // projeção conhecida e um refresh futuro reconcilia os dados completos.
    try {
      await SessionService.loadFromSession(session);
    } catch (error) {
      logger.warn("SessionService profile refresh deferred after successful switch", {
        error: extractErrorMessage(error),
        profileId,
      });
    }
  }

  static async switchProfile(profileId: string): Promise<void> {
    const session = await SessionService.getCurrentSession();
    if (!session) throw new Error("Not authenticated");

    const eventVersion = SessionService.authEventVersion;
    const operation = SessionService.profileSwitchQueue
      .catch(() => undefined)
      .then(() =>
        SessionService.performProfileSwitch(profileId, session, eventVersion),
      );

    // Mantém a fila utilizável mesmo quando o chamador recebe uma rejeição.
    SessionService.profileSwitchQueue = operation.catch(() => undefined);
    return operation;
  }

  // ── initializeSession ──────────────────────────────────────────────────────
  /**
   * Aguarda o INITIAL_SESSION ser processado. Falha de hidratação da sessão
   * inicial é preservada para que o provider possa expor estado degradado.
   */
  static async initializeSession(): Promise<void> {
    if (!SessionService.initialized) {
      SessionService.initialize();
    }
    await SessionService.initPromise;
    if (SessionService.initError) {
      throw SessionService.initError;
    }
  }

  // ── refreshSession ─────────────────────────────────────────────────────────
  static async refreshSession(): Promise<void> {
    CacheManager.invalidateSession();
    const session = await SessionService.getCurrentSession();
    if (session) await SessionService.loadFromSession(session);
  }

  static getAccessToken(): string | null {
    return SessionService.currentSession?.access_token ?? null;
  }

  // ── mapProfileFromDb ───────────────────────────────────────────────────────
  /**
   * Mapeia dados do banco para o tipo Profile do domínio
   * @param dbProfile - Dados brutos do banco para o tipo Profile
   * @returns Profile tipado para uso no domínio
   */
  private static mapProfileFromDb(dbProfile: DbProfileRow | SessionRpcProfileRow): Profile {
    return {
      id: dbProfile.id,
      userId: dbProfile.user_id,
      name: dbProfile.name,
      displayName: dbProfile.display_name ?? dbProfile.name,
      username: dbProfile.username,
      avatarUrl: dbProfile.avatar_url,
      bio: dbProfile.bio,
      profileType: dbProfile.profile_type,
      city: dbProfile.city,
      neighborhood: dbProfile.neighborhood,
      state: dbProfile.state ?? null,
      street: dbProfile.street ?? null,
      phone: dbProfile.telefone ?? null,
      whatsapp: dbProfile.whatsapp ?? null,
      locationId: dbProfile.location_id ?? null,
      isActive: dbProfile.is_active,
      verified: dbProfile.verified ?? false,
      createdAt: dbProfile.created_at,
    };
  }
}
