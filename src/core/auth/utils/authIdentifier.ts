export type AuthIdentifierKind = 'email' | 'username';

export interface AuthIdentifier {
  kind: AuthIdentifierKind;
  raw: string;
  value: string;
}

/**
 * Regra canônica de @usuário (mesma da criação de conta em
 * RegisterAccountStepSchema/ProfileIdentityPolicy): começa com letra,
 * 3–30 caracteres, só letras minúsculas, números e `_`.
 */
const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,29}$/;

/**
 * E-mail minimamente bem-formado para roteamento: um único `@`, partes
 * não-vazias e sem espaços. A autoridade final de validade continua sendo
 * o Supabase Auth — aqui só evitamos enviar lixo óbvio (queimando o token
 * de captcha de uso único) para a rota errada.
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

function parseUsername(candidate: string, raw: string): AuthIdentifier | null {
  const value = candidate.toLowerCase();
  if (!USERNAME_PATTERN.test(value)) return null;
  return { kind: 'username', raw, value };
}

/**
 * SSOT de roteamento do identificador de login/recuperação.
 *
 * Retorna `null` para identificador inválido — nunca um username vazio ou
 * um e-mail malformado disfarçado. Quem chama deve mostrar o erro sem
 * consumir captcha nem chamar o servidor.
 *
 * - `@joao`, `@@joao` e `joao` são o mesmo username (o rascunho de
 *   identidade pública também remove todos os `@` iniciais).
 * - `@` sozinho, username com espaço/acento/ponto ou fora do tamanho
 *   canônico é inválido, não "credencial incorreta".
 * - Contendo `@` interno, só é e-mail se for bem-formado; `joao@` e
 *   `a b@c.com` são inválidos em vez de irem para a rota de e-mail.
 */
export function parseAuthIdentifier(input: string): AuthIdentifier | null {
  const raw = input.trim();
  if (!raw) return null;

  const withoutLeadingAts = raw.replace(/^@+/, '');

  if (!withoutLeadingAts.includes('@')) {
    return parseUsername(withoutLeadingAts, raw);
  }

  const email = raw.toLowerCase();
  if (!EMAIL_PATTERN.test(email)) return null;

  const domain = email.slice(email.indexOf('@') + 1);
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return null;
  }

  return { kind: 'email', raw, value: email };
}
