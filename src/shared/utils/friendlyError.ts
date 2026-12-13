/**
 * friendlyError — barreira única entre erro técnico e usuário.
 *
 * Erro de provedor/banco (Supabase/PostgREST, rede, storage) nunca chega cru
 * ao toast/tela: inglês técnico, nome de constraint/tabela e código interno
 * viram mensagem PT-BR acionável. Mensagem já em PT-BR (regra de negócio do
 * próprio código) é preservada. Log interno continua com o erro cru — esta
 * função é só apresentação.
 */

export interface ErrorDetails {
  message: string;
  code: string;
  status: number | null;
  /** Campos do PostgREST/Supabase ("" quando ausentes). */
  details: string;
  hint: string;
}

/**
 * Núcleo único de extração de detalhes de erro (message/code/status).
 * Utilitários de domínio (ex.: authMessages) reusam daqui em vez de
 * duplicar a leitura — só mantêm as mensagens específicas do domínio.
 */
export function getErrorDetails(error: unknown): ErrorDetails {
  const empty = { message: "", code: "", status: null, details: "", hint: "" };
  if (typeof error === "string") return { ...empty, message: error };
  if (!error || typeof error !== "object") return empty;
  const text = (key: string): string =>
    key in error && typeof (error as Record<string, unknown>)[key] === "string"
      ? ((error as Record<string, unknown>)[key] as string)
      : "";
  const rawStatus =
    "status" in error ? error.status : "statusCode" in error ? error.statusCode : null;
  return {
    message: text("message"),
    code: text("code"),
    status: typeof rawStatus === "number" ? rawStatus : null,
    details: text("details"),
    hint: text("hint"),
  };
}

/**
 * Extração única da mensagem crua de um erro (uso interno: log, casamento
 * de mensagem, retorno de serviço — exibição passa por
 * getFriendlyErrorMessage). Cobre Error, string e objeto plano do
 * provedor (Supabase/PostgREST), que `instanceof Error` perdia e virava
 * "[object Object]". Sem mensagem: fallback se dado, senão String(error)
 * (null/undefined viram "").
 */
export function extractErrorMessage(error: unknown, fallback?: string): string {
  const { message } = getErrorDetails(error);
  if (message) return message;
  if (fallback !== undefined) return fallback;
  return error == null ? "" : String(error);
}

/** Mensagem já amigável: PT-BR do próprio código (acento ou vocabulário PT). */
function isFriendlyPortuguese(message: string): boolean {
  if (/[à-öø-ÿ]/i.test(message)) return true;
  return /\b(não|nao|erro ao|erro inesperado|inesperado|inesperada|provedor|senha|cadastro|cadastrado|cadastrada|falha|tente|informe|confira|selecione|preencha|obrigatório|obrigatorio|inválido|invalido|expirou|indisponível|indisponivel|aguarde|permissão|permissao|já existe|ja existe|não foi|nao foi|não é|nao e)\b/i.test(
    message,
  );
}

/** Limite de tentativas (429 / rate limit) — sinal único pra todos os domínios. */
export function isRateLimitError(error: unknown): boolean {
  const { message, code, status } = getErrorDetails(error);
  if (status === 429) return true;
  return /rate[_\s-]*limit|too many requests/i.test(`${code} ${message}`);
}

/**
 * Rede/serviço fora: falha operacional, não culpa do usuário nem do dado.
 * Não deve ser apresentada como credencial/dado inválido.
 */
export function isServiceUnavailableError(error: unknown): boolean {
  const { message, status } = getErrorDetails(error);
  if (status === 408 || (status !== null && status >= 500)) return true;
  return /failed to fetch|networkerror|network request failed|load failed|gateway timeout|connection timeout|timed out|timeout|fetch failed|err_network|err_internet_disconnected/i.test(
    message,
  );
}

const TECHNICAL =
  /duplicate key|violates .*constraint|relation .* does not exist|column .* does not exist|pgrst|postgrest|permission denied for|row-level security|invalid input syntax|syntax error|function .* does not exist|undefined (?:column|table|function)|null value in column|foreign key|check constraint|unique constraint|jwt|invalid claim|schema cache|bucket not found|payload too large|request entity too large|\[object Object\]|^\s*(?:\{\}|error:\s*\{\})\s*$/i;

export function getFriendlyErrorMessage(
  error: unknown,
  fallback = "Não foi possível concluir agora. Tente novamente em instantes.",
): string {
  const { message: raw, code, status } = getErrorDetails(error);
  const message = raw.trim();
  const signal = `${code} ${message}`;

  // Rede / serviço fora: não é culpa do usuário nem do dado.
  if (isServiceUnavailableError(error)) {
    return "Sem conexão ou serviço temporariamente indisponível. Verifique sua internet e tente novamente.";
  }

  if (isRateLimitError(error)) {
    return "Muitas tentativas em pouco tempo. Aguarde um pouco e tente novamente.";
  }

  // Permissão / RLS / sessão.
  if (
    code === "42501" ||
    status === 401 ||
    status === 403 ||
    /row-level security|permission denied|not authorized|unauthorized|forbidden|jwt expired|invalid jwt|auth session missing|session.*(?:missing|not found)/i.test(
      signal,
    )
  ) {
    return "Você não tem permissão para fazer isso ou sua sessão expirou. Faça login novamente e tente outra vez.";
  }

  // Duplicado.
  if (
    code === "23505" ||
    status === 409 ||
    /duplicate key|unique constraint|already exists/i.test(signal)
  ) {
    return "Isso já existe. Confira os dados e tente novamente.";
  }

  // Referência quebrada / registro sumiu.
  if (
    code === "23503" ||
    code === "PGRST116" ||
    status === 404 ||
    /foreign key|not found|no rows|0 rows/i.test(signal)
  ) {
    return "Não encontramos esse registro. Ele pode ter sido removido — atualize a página e tente novamente.";
  }

  // Dado inválido pro banco (formato, obrigatório, regra).
  if (
    code === "23514" ||
    code === "23502" ||
    code === "22P02" ||
    code === "22001" ||
    /check constraint|null value in column|invalid input syntax|value too long/i.test(signal)
  ) {
    return "Algum dado informado não é válido. Confira os campos e tente novamente.";
  }

  if (status === 413 || /payload too large|request entity too large|file size.*exceed|maximum allowed size/i.test(signal)) {
    return "O arquivo é grande demais. Envie um arquivo menor e tente novamente.";
  }

  if (/bucket not found|object not found|storage.*not found/i.test(signal)) {
    return "Não foi possível acessar o arquivo agora. Tente novamente em instantes.";
  }

  // Técnico conhecido ou inglês desconhecido: nunca cru.
  if (!message || TECHNICAL.test(message)) return fallback;
  if (isFriendlyPortuguese(message)) return message;
  return fallback;
}
