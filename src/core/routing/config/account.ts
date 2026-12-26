export const ACCOUNT_PATHS = {
  home: "/conta",
  profiles: "/conta?section=profiles",
  security: "/conta/seguranca",
  access: "/conta/seguranca#acesso",
  email: "/conta/seguranca#email",
  password: "/conta/seguranca#senha",
  mfa: "/conta/seguranca#mfa",
  notifications: "/conta/notificacoes",
  privacy: "/conta/privacidade",
  exportData: "/conta/privacidade#exportar",
  consentHistory: "/conta/privacidade#historico",
  preferences: "/conta/preferencias",
  accessibility: "/conta/preferencias#acessibilidade",
  addresses: "/conta/enderecos",
  favorites: "/conta/favoritos",
  profileSettings: "/conta/perfil/configuracoes",
} as const;

const ACCOUNT_SETTINGS_SHELL_PATHS = new Set<string>([
  ACCOUNT_PATHS.home,
  ACCOUNT_PATHS.security,
  ACCOUNT_PATHS.notifications,
  ACCOUNT_PATHS.privacy,
  ACCOUNT_PATHS.preferences,
  ACCOUNT_PATHS.addresses,
  ACCOUNT_PATHS.favorites,
  ACCOUNT_PATHS.profileSettings,
]);

/** Telas que trazem a própria moldura da conta (sem o cabeçalho e as abas do site). */
export function usesAccountSettingsShell(pathname: string): boolean {
  return (
    ACCOUNT_SETTINGS_SHELL_PATHS.has(pathname) ||
    pathname.startsWith(`${ACCOUNT_PATHS.home}/editar/`)
  );
}
