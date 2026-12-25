import { clearFirstPartyAnalyticsIdentifiers } from "../analyticsIdentifiers";

export interface ConsentPreferenceInput {
  analytics: boolean;
  marketing: boolean;
  geolocation: boolean;
}

export interface ConsentRecord {
  consent_type: string;
  granted: boolean;
}

/**
 * Escolha do usuário que já vale neste navegador mas ainda não foi
 * confirmada na conta. Persistido para a divergência local×servidor
 * nunca ser silenciosa: o banner reaparece com a escolha pré-preenchida
 * e um caminho de retry até o servidor confirmar.
 */
export interface PendingConsentSync {
  userId: string;
  records: ConsentRecord[];
}

/**
 * Falha de sincronização com a conta. `localApplied` diz a verdade sobre
 * este navegador: revogação aplicada localmente para Analytics/Sentry na
 * hora, mesmo sem confirmação do servidor; concessão opcional só é
 * aplicada localmente depois da confirmação, então `false` significa que
 * nada foi ativado.
 */
export class ConsentSyncError extends Error {
  readonly localApplied: boolean;
  readonly serverConfirmed = false as const;
  readonly pendingRecords: ConsentRecord[];

  constructor(input: {
    localApplied: boolean;
    pendingRecords: ConsentRecord[];
    cause?: unknown;
  }) {
    super(
      input.localApplied
        ? "Consent applied locally but not confirmed by the account"
        : "Consent not confirmed by the account and not applied locally",
    );
    if (input.cause !== undefined) {
      (this as { cause?: unknown }).cause = input.cause;
    }
    this.name = "ConsentSyncError";
    this.localApplied = input.localApplied;
    this.pendingRecords = input.pendingRecords;
  }
}

export const LOCAL_CONSENT_STORAGE_KEY = "lgpd-consent";
export const PENDING_CONSENT_SYNC_STORAGE_KEY = "lgpd-consent-pending-sync";
export const CONSENT_PREFERENCES_CHANGED_EVENT =
  "acheguese:consent-preferences-changed";

/** Tipos opcionais cuja concessão só ativa telemetria após o servidor confirmar. */
const OPTIONAL_CONSENT_TYPES = ["analytics", "marketing", "geolocation"] as const;
/** Conjunto gravado pelo banner; é ele que o retry do banner reenvia. */
const BANNER_CONSENT_TYPES = [
  "cookies",
  "analytics",
  "marketing",
  "geolocation",
  "privacy_policy",
] as const;

function isConsentRecord(value: unknown): value is ConsentRecord {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as ConsentRecord).consent_type === "string" &&
    typeof (value as ConsentRecord).granted === "boolean"
  );
}

function readLocalConsentRecords(): ConsentRecord[] | null {
  if (typeof window === "undefined") return null;

  try {
    const localConsent = window.localStorage.getItem(LOCAL_CONSENT_STORAGE_KEY);
    if (!localConsent) return null;

    const parsed = JSON.parse(localConsent) as unknown;
    if (!Array.isArray(parsed)) return null;

    return parsed.filter(isConsentRecord);
  } catch {
    // Storage bloqueado ou payload invalido: nenhuma permissao opcional deve
    // ser inferida. O consumidor permanece em fail-closed.
    return null;
  }
}

function notifyLocalConsentChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CONSENT_PREFERENCES_CHANGED_EVENT));
}

function writeLocalConsentRecords(records: ConsentRecord[]): boolean {
  if (typeof window === "undefined") return false;

  try {
    window.localStorage.setItem(
      LOCAL_CONSENT_STORAGE_KEY,
      JSON.stringify(records),
    );
  } catch {
    // Nao conseguiu gravar a escolha: apagar o registro antigo e o
    // fail-closed possivel — sem registro, nenhuma telemetria opcional
    // roda, inclusive uma concessao anterior que a revogacao nao
    // conseguiu sobrescrever.
    try {
      window.localStorage.removeItem(LOCAL_CONSENT_STORAGE_KEY);
    } catch {
      // Storage totalmente bloqueado: a leitura tambem falha fechada.
    }
    clearFirstPartyAnalyticsIdentifiers();
    notifyLocalConsentChanged();
    return false;
  }
  // Revogacao (ou rejeicao inicial): limpar ids antes de notificar, para
  // nenhum assinante observar "revogado mas id presente". Reconceder minta
  // id novo, nunca restaura o antigo.
  if (!records.some((r) => r.consent_type === "analytics" && r.granted)) {
    clearFirstPartyAnalyticsIdentifiers();
  }
  notifyLocalConsentChanged();
  return true;
}

function readPendingConsentSync(): PendingConsentSync | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(PENDING_CONSENT_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const { userId, records } = parsed as Partial<PendingConsentSync>;
    if (typeof userId !== "string" || !userId || !Array.isArray(records)) {
      return null;
    }
    const validRecords = records.filter(isConsentRecord);
    if (validRecords.length === 0) return null;
    return { userId, records: validRecords };
  } catch {
    return null;
  }
}

function writePendingConsentSync(pending: PendingConsentSync): boolean {
  if (typeof window === "undefined") return false;
  // Pendencia anterior do mesmo usuario de outro tipo nao pode ser
  // sobrescrita em silencio por uma nova.
  const existing = readPendingConsentSync();
  const merged: PendingConsentSync =
    existing && existing.userId === pending.userId
      ? { userId: pending.userId, records: mergeConsentRecords(existing.records, pending.records) }
      : pending;
  try {
    window.localStorage.setItem(
      PENDING_CONSENT_SYNC_STORAGE_KEY,
      JSON.stringify(merged),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Apaga a pendencia so se `confirmed` cobre todos os tipos pendentes com
 * o mesmo valor: concluir o conjunto do banner nao pode apagar em
 * silencio uma pendencia de outro tipo (ex.: notificacoes da conta).
 */
function clearPendingConsentSync(userId: string, confirmed?: ConsentRecord[]): void {
  const pending = readPendingConsentSync();
  if (!pending || pending.userId !== userId) return;
  if (
    confirmed &&
    !pending.records.every(
      (record) => grantedOf(confirmed, record.consent_type) === record.granted,
    )
  ) {
    return;
  }
  try {
    window.localStorage.removeItem(PENDING_CONSENT_SYNC_STORAGE_KEY);
  } catch {
    // Se nao apagar, o banner pede retry uma vez a mais; o retry e
    // idempotente em efeito (reenvia a mesma escolha).
  }
}

/** Aplica `updates` sobre `existing` por tipo, preservando os demais tipos. */
function mergeConsentRecords(
  existing: ConsentRecord[],
  updates: ConsentRecord[],
): ConsentRecord[] {
  const merged = [...existing];
  for (const update of updates) {
    const index = merged.findIndex((r) => r.consent_type === update.consent_type);
    if (index >= 0) merged[index] = update;
    else merged.push(update);
  }
  return merged;
}

function grantedOf(records: ConsentRecord[], consentType: string): boolean | undefined {
  return records.find((r) => r.consent_type === consentType)?.granted;
}

/**
 * Estado interino gravado antes do servidor confirmar: revogações valem
 * já (Analytics/Sentry param na notificação síncrona), concessões
 * opcionais novas ficam desligadas até a confirmação. Concessão que já
 * estava ativa continua ativa — não é concessão nova.
 */
function interimRecords(
  previous: ConsentRecord[],
  desired: ConsentRecord[],
): ConsentRecord[] {
  const interim = desired.map((record) => {
    const isOptional = (OPTIONAL_CONSENT_TYPES as readonly string[]).includes(
      record.consent_type,
    );
    if (isOptional && record.granted && grantedOf(previous, record.consent_type) !== true) {
      return { consent_type: record.consent_type, granted: false };
    }
    return record;
  });
  return mergeConsentRecords(previous, interim);
}

/** Revogações primeiro: se o servidor falhar no meio, o que gravou é o restritivo. */
function revocationsFirst(records: ConsentRecord[]): ConsentRecord[] {
  return [...records].sort((a, b) => Number(a.granted) - Number(b.granted));
}

async function recordConsentsOnServer(input: {
  records: ConsentRecord[];
  userAgent: string;
  termsVersion?: string;
  privacyVersion?: string;
}): Promise<void> {
  const { PrivacyRpcService } = await import("./PrivacyRpcService");
  for (const consent of revocationsFirst(input.records)) {
    await PrivacyRpcService.recordConsent({
      consentType: consent.consent_type,
      granted: consent.granted,
      userAgent: input.userAgent,
      termsVersion: input.termsVersion ?? "1.0",
      privacyVersion: input.privacyVersion ?? "1.0",
    });
  }
}

/**
 * SSOT client de consentimento. Banner, página de privacidade da conta e
 * aceite de termos passam por aqui; ninguém grava `lgpd-consent` nem chama
 * o RPC de consentimento por fora, senão local e servidor viram duas
 * autoridades (revogar na conta não parava Analytics/Sentry, que leem o
 * estado local; salvar no banner divergia do servidor em silêncio).
 */
export class ConsentService {
  static getLocalConsentRecords(): ConsentRecord[] | null {
    return readLocalConsentRecords();
  }

  static hasGrantedLocalConsent(consentType: string): boolean {
    return Boolean(
      readLocalConsentRecords()?.some(
        (consent) =>
          consent.consent_type === consentType && consent.granted === true,
      ),
    );
  }

  /** Pendência de confirmação na conta, só se for do usuário atual. */
  static getPendingConsentSync(userId?: string): PendingConsentSync | null {
    const pending = readPendingConsentSync();
    if (!pending) return null;
    if (userId && pending.userId !== userId) return null;
    return pending;
  }

  static subscribeToLocalConsent(listener: () => void): () => void {
    if (typeof window === "undefined") return () => undefined;

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== LOCAL_CONSENT_STORAGE_KEY) return;
      // Outra aba revogou: o localStorage ja foi limpo la, mas o
      // education_session_id e sessionStorage por aba — limpar o desta.
      let granted = false;
      try {
        const parsed = event.newValue ? JSON.parse(event.newValue) : null;
        granted = Array.isArray(parsed) && parsed.some(
          (r) => r?.consent_type === "analytics" && r?.granted === true,
        );
      } catch { granted = false; }
      if (!granted) clearFirstPartyAnalyticsIdentifiers();
      listener();
    };
    const handleConsentChange = () => listener();

    window.addEventListener("storage", handleStorage);
    window.addEventListener(
      CONSENT_PREFERENCES_CHANGED_EVENT,
      handleConsentChange,
    );

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(
        CONSENT_PREFERENCES_CHANGED_EVENT,
        handleConsentChange,
      );
    };
  }

  /**
   * Lê o estado efetivo e reconcilia local×servidor para usuário logado:
   * o mais restritivo vence neste navegador (revogação feita em outro
   * aparelho para Analytics/Sentry aqui na hora) e, se o estado local
   * restritivo ainda não existe no servidor (escolha anônima, sync que
   * falhou), grava a pendência para o banner pedir o retry — divergência
   * nunca fica só no log.
   */
  static async getExistingConsents(
    userId?: string,
  ): Promise<ConsentRecord[] | null> {
    const localConsent = readLocalConsentRecords();

    // Visitante anonimo permanece 100% local: nao carregar Supabase apenas para
    // descobrir que ainda nao ha consentimento persistido no navegador.
    if (!userId) return localConsent;

    // Ja existe escolha aguardando confirmacao: ela e a intencao mais
    // recente do usuario e o banner vai oferecer o retry. Reconciliar por
    // cima poderia desfazer o estado interino restritivo.
    if (readPendingConsentSync()?.userId === userId) return localConsent;

    const { supabase } = await import("@/integrations/supabase");
    const { data, error } = await supabase
      .from("user_consents")
      .select("consent_type, granted")
      .eq("user_id", userId)
      .is("revoked_at", null);

    if (error) throw error;

    const serverRecords = ((data ?? []) as ConsentRecord[]).filter(isConsentRecord);

    if (!localConsent) {
      if (serverRecords.length > 0) {
        // Cache local e best-effort. Se o browser bloquear storage, a leitura do
        // backend continua valida, mas permissões opcionais permanecem desligadas
        // no gate local desta sessao.
        writeLocalConsentRecords(serverRecords);
      }
      return serverRecords;
    }

    const types = new Set([
      ...localConsent.map((r) => r.consent_type),
      ...serverRecords.map((r) => r.consent_type),
    ]);
    const merged: ConsentRecord[] = [...types].map((consentType) => {
      const local = grantedOf(localConsent, consentType);
      const server = grantedOf(serverRecords, consentType);
      // Presente dos dois lados: o mais restritivo vence. So de um lado:
      // esse lado manda neste navegador, e a ausencia no servidor vira
      // pendencia abaixo se for tipo do banner.
      return {
        consent_type: consentType,
        granted:
          local !== undefined && server !== undefined
            ? local && server
            : (local ?? server ?? false),
      };
    });

    const localChanged = merged.some(
      (record) => grantedOf(localConsent, record.consent_type) !== record.granted,
    );
    if (localChanged) writeLocalConsentRecords(merged);

    const unconfirmed = merged.filter(
      (record) =>
        (BANNER_CONSENT_TYPES as readonly string[]).includes(record.consent_type) &&
        grantedOf(serverRecords, record.consent_type) !== record.granted,
    );
    if (unconfirmed.length > 0) {
      // O retry do banner reenvia o conjunto inteiro do banner, nao so o
      // tipo divergente: a escolha e uma so.
      const desired = BANNER_CONSENT_TYPES.map((consentType) => ({
        consent_type: consentType,
        granted:
          grantedOf(merged, consentType) ??
          (consentType === "cookies" || consentType === "privacy_policy"),
      }));
      writePendingConsentSync({ userId, records: desired });
    }

    return merged;
  }

  static async saveConsentPreferences(input: {
    userId?: string;
    preferences: ConsentPreferenceInput;
    userAgent: string;
  }): Promise<void> {
    const desired: ConsentRecord[] = [
      { consent_type: "cookies", granted: true },
      { consent_type: "analytics", granted: input.preferences.analytics },
      { consent_type: "marketing", granted: input.preferences.marketing },
      { consent_type: "geolocation", granted: input.preferences.geolocation },
      { consent_type: "privacy_policy", granted: true },
    ];

    // Para visitante anonimo, salvar localmente e suficiente: o estado
    // local e a unica autoridade. O RPC so entra no bundle quando existe
    // usuario autenticado que precisa persistir no backend.
    if (!input.userId) {
      const merged = mergeConsentRecords(readLocalConsentRecords() ?? [], desired);
      if (!writeLocalConsentRecords(merged)) {
        throw new Error("Consent storage unavailable");
      }
      return;
    }

    const previous = readLocalConsentRecords() ?? [];
    // Revogacao vale ja neste navegador, antes de qualquer rede.
    if (!writeLocalConsentRecords(interimRecords(previous, desired))) {
      throw new Error("Consent storage unavailable");
    }
    if (!writePendingConsentSync({ userId: input.userId, records: desired })) {
      throw new ConsentSyncError({ localApplied: true, pendingRecords: desired });
    }

    try {
      await recordConsentsOnServer({ records: desired, userAgent: input.userAgent });
    } catch (cause) {
      // Estado interino restritivo fica valendo e a pendencia fica
      // gravada: o erro e honesto e o banner oferece o retry.
      throw new ConsentSyncError({
        localApplied: true,
        pendingRecords: desired,
        cause,
      });
    }

    const confirmed = mergeConsentRecords(readLocalConsentRecords() ?? [], desired);
    if (!writeLocalConsentRecords(confirmed)) {
      // Servidor confirmou, mas a concessao nao ativou neste navegador.
      // Pendencia fica: retry reenvia e grava o local.
      throw new ConsentSyncError({ localApplied: false, pendingRecords: desired });
    }
    clearPendingConsentSync(input.userId, desired);
  }

  /**
   * Um tipo de consentimento (página da conta, aceite de termos) pela
   * mesma SSOT: revogar aplica local na hora e depois confirma no
   * servidor; conceder confirma no servidor e só então ativa local.
   */
  static async recordConsentPreference(input: {
    userId: string;
    consentType: string;
    granted: boolean;
    userAgent: string;
    termsVersion?: string;
    privacyVersion?: string;
  }): Promise<void> {
    if (!input.userId) throw new Error("Sessao nao encontrada");
    const desired: ConsentRecord[] = [
      { consent_type: input.consentType, granted: input.granted },
    ];

    if (!input.granted) {
      const merged = mergeConsentRecords(readLocalConsentRecords() ?? [], desired);
      if (!writeLocalConsentRecords(merged)) {
        throw new Error("Consent storage unavailable");
      }
      if (!writePendingConsentSync({ userId: input.userId, records: desired })) {
        throw new ConsentSyncError({ localApplied: true, pendingRecords: desired });
      }
      try {
        await recordConsentsOnServer({ records: desired, ...input });
      } catch (cause) {
        throw new ConsentSyncError({
          localApplied: true,
          pendingRecords: desired,
          cause,
        });
      }
      clearPendingConsentSync(input.userId, desired);
      return;
    }

    if (!writePendingConsentSync({ userId: input.userId, records: desired })) {
      throw new ConsentSyncError({ localApplied: false, pendingRecords: desired });
    }
    try {
      await recordConsentsOnServer({ records: desired, ...input });
    } catch (cause) {
      // Nada foi aplicado em nenhum lado: sem divergencia, sem pendencia.
      clearPendingConsentSync(input.userId, desired);
      throw new ConsentSyncError({
        localApplied: false,
        pendingRecords: desired,
        cause,
      });
    }
    const merged = mergeConsentRecords(readLocalConsentRecords() ?? [], desired);
    if (!writeLocalConsentRecords(merged)) {
      throw new ConsentSyncError({ localApplied: false, pendingRecords: desired });
    }
    clearPendingConsentSync(input.userId, desired);
  }

  /**
   * Toggle de UM consentimento opcional (onda 277), pela mesma SSOT da
   * onda 282: autenticado delega a recordConsentPreference (pending sync
   * + ConsentSyncError); anonimo grava so local (unica autoridade).
   */
  static async updateConsentPreference(input: {
    userId?: string;
    consentType: string;
    granted: boolean;
    userAgent: string;
  }): Promise<void> {
    if (input.userId) {
      await ConsentService.recordConsentPreference({
        userId: input.userId,
        consentType: input.consentType,
        granted: input.granted,
        userAgent: input.userAgent,
      });
      return;
    }
    const merged = mergeConsentRecords(readLocalConsentRecords() ?? [], [
      { consent_type: input.consentType, granted: input.granted },
    ]);
    if (!writeLocalConsentRecords(merged)) {
      throw new Error("Consent storage unavailable");
    }
  }

  /**
   * Reconcilia revogacoes explicitas do ledger com o gate local (onda 277):
   * granted=false do servidor derruba o gate local; concessao do servidor
   * nunca abre o gate por aqui. Retorna true se o gate mudou.
   */
  static reconcileRevocationsFromServer(
    serverRecords: readonly ConsentRecord[],
  ): boolean {
    const localRecords = readLocalConsentRecords();
    if (!localRecords) return false;
    const revocations = serverRecords.filter(
      (record) =>
        !record.granted &&
        localRecords.some(
          (local) => local.consent_type === record.consent_type && local.granted,
        ),
    );
    if (revocations.length === 0) return false;
    return writeLocalConsentRecords(
      mergeConsentRecords(localRecords, [...revocations]),
    );
  }
}
