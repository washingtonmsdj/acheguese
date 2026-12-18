import { resolveSafeHttpUrl } from "@/shared/utils/safeRedirect";
import { isValidPhone } from "@/shared/utils/validation";

export function onlyDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

export function normalizeBrazilWhatsAppNumber(value: string | null | undefined): string | null {
  let digits = onlyDigits(value);
  if (!digits) return null;

<<<<<<< ours
  // Nao-geografico (0800/0300/0500/0900) nao tem WhatsApp: sem link em
  // vez de wa.me morto -- mesma guarda do buildTelUrl (onda 29). Antes
  // o tronco era removido e "0800 123 4567" virava wa.me/558001234567.
  if (/^0[3589]00\d{7}$/.test(digits)) return null;

  // Prefixo internacional discado (00), forma com operadora
  // (0 + CSP + DDD + assinante, resíduo declarado da onda 29: o tel ja
  // normalizava, o WhatsApp gerava wa.me/2171... morto) e tronco
  // nacional (0) nao fazem parte do numero: 0055..., 0 21 71 99999-0000,
  // 0 71 99999-0000. Operadora antes do tronco: 13/14 digitos comecando
  // em 0 so pode ser 0+CSP (tronco tem no maximo 12).
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (/^0\d{12,13}$/.test(digits)) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);

  // Nacional (DDD + assinante) tem 10/11 digitos e ganha o pais. O
  // comprimento decide, nao o prefixo: DDD 55 existe (ex.: Santa Maria/RS)
  // e "(55) 99999-0000" NAO e numero internacional -- tratar como tal
  // gerava wa.me/55999990000 (pais 55 + assinante sem DDD), link morto
  // para toda empresa de DDD 55, cujo numero o writer aceita (10/11).
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;

  // Ja internacional: 55 + nacional (12/13) ou outro pais em formato
  // E.164 (ate 15 digitos), como gravado por importacao/claim.
  if (digits.length >= 12 && digits.length <= 15) return digits;

  // Curto demais p/ ser telefone: sem link em vez de wa.me morto --
  // os callers ja escondem o CTA quando o retorno e null.
  return null;
=======
  // DDI 55 só é removido quando sobra um número nacional completo
  // (12/13 dígitos no total). Qualquer outro comprimento é número
  // impossível: fail-closed (null) em vez de montar wa.me morto ou
  // para o assinante errado. A forma nacional segue o SSOT isValidPhone.
  const national =
    (digits.length === 12 || digits.length === 13) && digits.startsWith("55")
      ? digits.slice(2)
      : digits;

  if (!isValidPhone(national)) return null;
  return `55${national}`;
>>>>>>> theirs
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message?: string,
): string | null {
  const number = normalizeBrazilWhatsAppNumber(phone);
  if (!number) return null;

  const params = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${number}${params}`;
}

// Números de serviço BR sem DDD, legítimos como telefone de empresa:
// 0800/0300/0500 + 7 dígitos e SAC 3003/4003/4004 + 4 dígitos.
const SERVICE_NUMBER_REGEX = /^(?:0[35]00|0800)\d{7}$|^(?:3003|400[34])\d{4}$/;

export function buildTelUrl(phone: string | null | undefined): string | null {
<<<<<<< ours
  const raw = (phone ?? "").trim();
  const digits = onlyDigits(raw);
  if (!digits) return null;

  // Codigos curtos de utilidade/emergencia (192, 188, 1331) e numeros
  // nao-geograficos (0800/0300/0500/0900) discam como estao: prefixar
  // +55 quebraria a chamada.
  if (digits.length <= 5 || /^0[3589]00\d{7}$/.test(digits)) {
    return `tel:${digits}`;
  }

  // Internacional explicito (+55..., 0055...): E.164 com "+". Sem ele o
  // discador le "55" como DDD e o resto como assinante invalido -- era
  // o CTA "Ligar" morto de numero gravado por importacao/claim, mesmo
  // registro cujo WhatsApp a onda 28 ja normalizava.
  if (raw.startsWith("+")) {
    return digits.length <= 15 ? `tel:+${digits}` : null;
  }
  if (digits.startsWith("00")) {
    const international = digits.slice(2);
    return international.length >= 7 && international.length <= 15
      ? `tel:+${international}`
      : null;
  }

  // Tronco nacional (0 + DDD + assinante) e forma com operadora
  // (0 + CSP + DDD + assinante) nao fazem parte do numero.
  let national = digits;
  if (/^0\d{12,13}$/.test(digits)) national = digits.slice(3);
  else if (/^0\d{10,11}$/.test(digits)) national = digits.slice(1);

  // Nacional (DDD + assinante) ganha o pais, como no WhatsApp (DDD 55
  // incluso); 12-15 ja e E.164 sem o "+".
  if (national.length === 10 || national.length === 11) {
    return `tel:+55${national}`;
  }
  if (national.length >= 12 && national.length <= 15) {
    return `tel:+${national}`;
  }

  // Assinante sem DDD disca localmente; longo demais nao e telefone.
  return national.length < 10 ? `tel:${national}` : null;
=======
  const digits = onlyDigits(phone);
  if (!digits) return null;

  // DDI 55 só é removido com 12/13 dígitos totais; o restante precisa ser
  // nacional válido (SSOT isValidPhone) e sai em E.164 discável.
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    const national = digits.slice(2);
    return isValidPhone(national) ? `tel:+55${national}` : null;
  }

  if (SERVICE_NUMBER_REGEX.test(digits)) return `tel:${digits}`;

  // Sem prova de número discável, nenhum tel: é montado (fail-closed):
  // consumidores já tratam null escondendo o CTA ou o href.
  return isValidPhone(digits) ? `tel:${digits}` : null;
>>>>>>> theirs
}

export function buildMailtoUrl(
  email: string | null | undefined,
  options: {
    subject?: string;
    body?: string;
  } = {},
): string | null {
  const value = (email ?? "").trim();
  if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return null;
  }

  const params = new URLSearchParams();
  if (options.subject) params.set("subject", options.subject);
  if (options.body) params.set("body", options.body);

  const query = params.toString();
  return `mailto:${encodeURIComponent(value)}${query ? `?${query}` : ""}`;
}

export function buildMailtoShareUrl(
  options: {
    subject?: string;
    body?: string;
  } = {},
): string | null {
  const params = new URLSearchParams();
  if (options.subject) params.set("subject", options.subject);
  if (options.body) params.set("body", options.body);

  const query = params.toString();
  return query ? `mailto:?${query}` : "mailto:";
}

const SOCIAL_HANDLE_REGEX = /^[A-Za-z0-9._-]{1,100}$/;
const EXPLICIT_PROTOCOL_REGEX = /^[a-z][a-z\d+.-]*:/i;

function hostMatches(hostname: string, allowedHost: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === allowedHost || normalized.endsWith(`.${allowedHost}`);
}

function buildSocialUrl(
  value: string | null | undefined,
  allowedHost: string,
  pathPrefix = "",
): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;

  const withoutAt = raw.replace(/^@/, "");
  const shouldParseAsUrl = EXPLICIT_PROTOCOL_REGEX.test(raw) || raw.includes("/");
  const normalizedUrl = shouldParseAsUrl
    ? resolveSafeHttpUrl(raw, { context: `contact-social-${allowedHost}` })
    : SOCIAL_HANDLE_REGEX.test(withoutAt)
      ? resolveSafeHttpUrl(`${allowedHost}/${pathPrefix}${withoutAt}`, {
          context: `contact-social-${allowedHost}`,
        })
      : null;

  if (!normalizedUrl) {
    return null;
  }

  const parsed = new URL(normalizedUrl);
  if (!hostMatches(parsed.hostname, allowedHost)) {
    return null;
  }

  return parsed.href;
}

export function buildWebsiteUrl(value: string | null | undefined): string | null {
  return resolveSafeHttpUrl(value, { context: "contact-website" });
}

export function buildInstagramUrl(value: string | null | undefined): string | null {
  return buildSocialUrl(value, "instagram.com");
}

export function buildFacebookUrl(value: string | null | undefined): string | null {
  return buildSocialUrl(value, "facebook.com");
}

export function buildLinkedInUrl(value: string | null | undefined): string | null {
  return buildSocialUrl(value, "linkedin.com", "in/");
}

export function openContactUrl(url: string | null | undefined): boolean {
  if (!url || typeof window === "undefined") {
    return false;
  }

  if (!/^(tel|mailto|sms):/i.test(url)) {
    return false;
  }

  window.location.assign(url);
  return true;
}

export function buildGoogleMapsDirectionsUrl(latitude: number, longitude: number): string {
  const params = new URLSearchParams({
    api: "1",
    destination: `${latitude},${longitude}`,
    travelmode: "driving",
  });

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsSearchUrl(query: string): string {
  const params = new URLSearchParams({
    api: "1",
    query,
  });

  return `https://www.google.com/maps/search/?${params.toString()}`;
}
