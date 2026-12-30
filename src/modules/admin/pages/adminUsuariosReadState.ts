/**
 * SSOT do estado de leitura de /admin/usuarios.
 *
 * Sem dado provado, contador nenhum pode afirmar 0: carga e erro
 * exibem "—" e o título não afirma quantidade. Erro com dado já
 * lido mantém a lista/contadores visíveis, marcados como
 * desatualizados — nunca apaga o provado nem o apresenta como atual.
 */
export type AdminUsuariosReadState = "loading" | "error" | "stale" | "ready";

export function resolveAdminUsuariosReadState(input: {
  hasData: boolean;
  isLoading: boolean;
  isError: boolean;
}): AdminUsuariosReadState {
  if (!input.hasData) {
    return input.isError ? "error" : "loading";
  }
  return input.isError ? "stale" : "ready";
}

/** Contador só existe com leitura provada; 0 real continua 0. */
export function adminUsuariosStatDisplay(
  hasData: boolean,
  value: number,
): string {
  return hasData ? String(value) : "—";
}

export function adminUsuariosListTitle(
  state: AdminUsuariosReadState,
  count: number,
): string {
  switch (state) {
    case "loading":
      return "Carregando...";
    case "error":
      return "Não foi possível carregar";
    case "stale":
      return `${count} usuário(s) (desatualizado)`;
    case "ready":
      return `${count} usuário(s)`;
  }
}
