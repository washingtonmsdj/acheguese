/**
 * SSOT de leitura da pagina de roles (onda 319A).
 *
 * Erro/carga nunca vira zero nem lista vazia: contador so e numero
 * quando as stats foram lidas; ausencia de uma chave em `byRole`
 * com stats lidas e zero real. A lista distingue carregando, erro,
 * vazio provado e pronta.
 */

export type RolesListState = "loading" | "error" | "empty" | "ready";

export function rolesListState(input: {
  isLoading: boolean;
  isError: boolean;
  itemCount: number | undefined;
}): RolesListState {
  if (input.isLoading) return "loading";
  if (input.isError || input.itemCount === undefined) return "error";
  return input.itemCount === 0 ? "empty" : "ready";
}

/** Contador de stats: "—" ate ler (carga/erro), numero depois. */
export function roleStatDisplay(
  statsLoaded: boolean,
  value: number | undefined,
): string {
  if (!statsLoaded) return "—";
  return String(value ?? 0);
}

/** Percentual de roles ativos: null sem stats ou sem total (nao 0%). */
export function activeRolesPercent(
  stats: { totalRoles: number; activeRoles: number } | undefined,
): number | null {
  if (!stats || stats.totalRoles <= 0) return null;
  return Math.round((stats.activeRoles / stats.totalRoles) * 100);
}
