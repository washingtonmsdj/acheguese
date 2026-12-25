/**
 * Modelo fail-closed das abas do admin de motoristas (onda 345B).
 *
 * SSOT das abas válidas: `activeTab` chega como `string` solta do pai;
 * valor desconhecido/em branco fazia o Radix não selecionar aba nenhuma
 * e a área de conteúdo ficava vazia — admin sem gestão, sem erro e sem
 * caminho de volta (erro disfarçado de vazio). Aqui qualquer valor fora
 * do conjunto provado cai para "gestao", a aba operacional padrão.
 *
 * As métricas também não podem contar o mesmo motorista duas vezes:
 * linhas duplicadas (mesmo id) ou sem identidade provada inflam
 * cadastrados/online/corridas na aba Métricas, enquanto a lista da
 * gestão já deduplica. A fronteira é a mesma: identidade é o id
 * aparado e não-vazio, primeira ocorrência vence.
 */

import type { DriverRequest } from "./types";

export const ADMIN_MOTORISTAS_TABS = [
  "gestao",
  "metricas",
  "cancelamento",
  "reputacao",
  "configuracoes",
] as const;

export type AdminMotoristasTab = (typeof ADMIN_MOTORISTAS_TABS)[number];

export const ADMIN_MOTORISTAS_DEFAULT_TAB: AdminMotoristasTab = "gestao";

export function resolveAdminMotoristasTab(
  value: unknown,
): AdminMotoristasTab {
  return typeof value === "string" &&
    (ADMIN_MOTORISTAS_TABS as readonly string[]).includes(value)
    ? (value as AdminMotoristasTab)
    : ADMIN_MOTORISTAS_DEFAULT_TAB;
}

/**
 * Motoristas que podem entrar nas métricas: array provado, linha objeto,
 * id string não-vazia após aparar, sem duplicar identidade.
 */
export function adminMotoristasMetricDrivers(
  drivers: unknown,
): DriverRequest[] {
  if (!Array.isArray(drivers)) return [];

  const seen = new Set<string>();
  const result: DriverRequest[] = [];

  for (const driver of drivers) {
    if (!driver || typeof driver !== "object") continue;
    const id = (driver as { id?: unknown }).id;
    if (typeof id !== "string") continue;
    const identity = id.trim();
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    result.push(driver as DriverRequest);
  }

  return result;
}
