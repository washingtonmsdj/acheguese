/**
 * Teto da RPC de listagem (list_trust_events_admin /
 * list_trust_admin_actions_admin): pedir acima disso truncaria em silêncio e
 * a paginação por cursor afirmaria fim de fila falso.
 */
export const TRUST_ADMIN_LIST_LIMITS = { DEFAULT: 50, MAX: 200 } as const;
