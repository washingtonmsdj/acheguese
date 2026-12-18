export type AuthReturnContextKind =
  | "business"
  | "conversation"
  | "account"
  | "community"
  | "generic";

export interface AuthReturnContext {
  label: string;
  kind: AuthReturnContextKind;
}

const PORTUGUESE_CONNECTORS = new Set(["a", "as", "da", "das", "de", "do", "dos", "e", "em"]);

/**
 * Slug ilegível (percent-encoding malformado, resíduo de dupla codificação,
 * controle ou separador decodificado) retorna "" e o chamador degrada para o
 * contexto genérico: nunca crash no render, nunca label inventado. O
 * safeRedirect já barra o malformado simples, mas dupla/tripla codificação e
 * `%00` passam por ele — esta é a última linha antes da UI de Auth.
 */
function titleCaseSlug(slug: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    return "";
  }
  if (/[%][0-9a-fA-F]|[\p{Cc}/\\]/u.test(decoded)) return "";

  const words = decoded
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("pt-BR")
    .split(" ")
    .filter(Boolean);

  return words
    .map((word, index) => {
      if (index > 0 && PORTUGUESE_CONNECTORS.has(word)) return word;
      return word.charAt(0).toLocaleUpperCase("pt-BR") + word.slice(1);
    })
    .join(" ");
}

/**
 * Converte somente destinos internos já sanitizados em uma descrição amigável.
 * Não busca nem confia em texto arbitrário da URL; rotas desconhecidas usam um
 * fallback neutro. Assim Login e Primeiro acesso podem explicar para onde a
 * pessoa voltará sem transformar query string em conteúdo de interface.
 *
 * Contextos específicos de verticais só devem ser reconhecidos enquanto a
 * vertical fizer parte do grafo ativo. Verticais pausadas continuam com suas
 * rotas/código preservados, mas degradam para o fallback neutro na UX de Auth.
 */
export function getAuthReturnContext(path: string): AuthReturnContext {
  const pathname = path.split(/[?#]/, 1)[0] || "/";

  if (/^\/mensagens(?:\/|$)/.test(pathname)) {
    return { label: "Conversas", kind: "conversation" };
  }

  if (/^\/conta(?:\/|$)/.test(pathname)) {
    return { label: "Minha conta", kind: "account" };
  }

  if (pathname === "/empresas/cadastrar") {
    return { label: "Cadastro da empresa", kind: "business" };
  }

  const premiumBusinessMatch = pathname.match(/^\/p\/([^/]+)/);
  if (premiumBusinessMatch?.[1]) {
    const label = titleCaseSlug(premiumBusinessMatch[1]);
    if (label) return { label, kind: "business" };
  }

  if (/^\/empresas\/[^/]+\/catalogo(?:\/|$)/.test(pathname)) {
    return { label: "Catálogo da empresa", kind: "business" };
  }

  return { label: "onde parou", kind: "generic" };
}
