/**
 * SSOT dos dados críticos offline.
 *
 * Quem grava é `useOfflineMode` (página /offline-settings); quem lê sem
 * rede é `public/offline.js`, que não pode importar daqui — os literais
 * dele são conferidos contra estas constantes em
 * tests/architecture/offline-page-accessibility.test.ts.
 *
 * Sem dado real do usuário não há pacote: nada de contato, aviso ou
 * edifício de exemplo tratado como se fosse do usuário.
 */

export const OFFLINE_CRITICAL_CACHE_NAME = "acheguese-critical-v1";
/** Cache da era "LocalConnect": só é apagado, nunca lido. */
export const LEGACY_OFFLINE_CRITICAL_CACHE_NAME = "localconnect-critical-v1";
export const OFFLINE_CONTACTS_CACHE_PATH = "/offline-data/emergency-contacts";
export const OFFLINE_ALERTS_CACHE_PATH = "/offline-data/important-alerts";
export const OFFLINE_CRITICAL_STORAGE_KEY = "offline_critical_data";

export interface OfflineEmergencyContacts {
  portaria: string;
  sindico: string;
  emergencia: string;
}

export interface OfflineImportantAlert {
  id: string;
  title: string;
  content: string;
  date: string;
  type: string;
}

export interface OfflineBuildingInfo {
  name: string;
  address: string;
  cep: string;
}

export interface OfflineCriticalData {
  emergencyContacts: OfflineEmergencyContacts;
  importantAlerts: OfflineImportantAlert[];
  buildingInfo: OfflineBuildingInfo;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Normaliza a entrada e devolve `null` quando não há nada real para
 * salvar (só espaços, só o 190/193 fixo ou estrutura inválida). Erro e
 * vazio nunca viram "salvo com sucesso".
 */
export function sanitizeCriticalData(
  input: unknown,
): OfflineCriticalData | null {
  const root = record(input);
  const contacts = record(root.emergencyContacts);
  const building = record(root.buildingInfo);
  const rawAlerts = Array.isArray(root.importantAlerts)
    ? root.importantAlerts
    : [];

  const data: OfflineCriticalData = {
    emergencyContacts: {
      portaria: text(contacts.portaria),
      sindico: text(contacts.sindico),
      emergencia: text(contacts.emergencia) || "190 / 193",
    },
    importantAlerts: rawAlerts
      .map((alert, index) => {
        const item = record(alert);
        return {
          id: text(item.id) || String(index + 1),
          title: text(item.title),
          content: text(item.content),
          date: text(item.date),
          type: text(item.type) || "info",
        };
      })
      .filter((alert) => alert.title || alert.content),
    buildingInfo: {
      name: text(building.name),
      address: text(building.address),
      cep: text(building.cep),
    },
  };

  const hasUserData =
    data.emergencyContacts.portaria !== "" ||
    data.emergencyContacts.sindico !== "" ||
    data.importantAlerts.length > 0 ||
    data.buildingInfo.name !== "" ||
    data.buildingInfo.address !== "" ||
    data.buildingInfo.cep !== "";

  return hasUserData ? data : null;
}

/** `null` para ausente, corrompido ou sem dado real — nunca um mock. */
export function parseCriticalData(
  raw: string | null | undefined,
): OfflineCriticalData | null {
  if (!raw) return null;
  try {
    return sanitizeCriticalData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function loadCriticalData(): OfflineCriticalData | null {
  try {
    return parseCriticalData(
      window.localStorage.getItem(OFFLINE_CRITICAL_STORAGE_KEY),
    );
  } catch {
    return null;
  }
}
