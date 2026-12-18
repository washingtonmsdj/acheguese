import { whatsappNumber } from "./foodCatalog";

/**
 * Portao fail-closed do WhatsApp da vitrine (contrato Onda 6, Gastronomia A).
 *
 * Formato valido nunca foi autorizacao: o CTA de pedido so existe quando o
 * estabelecimento provou posse do numero e consentiu, com registro vigente.
 * Qualquer duvida => null (sem CTA), igual ao estado atual de `FoodPlace.whatsapp`.
 *
 * Este modulo ainda NAO esta ligado em `foodCatalog.ts` (FOOD_PLACES segue
 * derivando de `b.phone` por formato): ligar o portao com registry vazio
 * apagaria todo CTA existente. A ligacao acontece junto do primeiro piloto
 * com opt-in coletado, com decisao do dono. Persistencia/migration: pos-#660,
 * fora do lote das 92.
 */
export type WhatsappOptInStatus =
  | "unverified" // padrao de tudo que veio do export territorial
  | "pending" // dono reivindicou, codigo enviado, nao confirmado
  | "verified_opt_in" // posse provada + consentimento registrado e vigente
  | "opted_out" // dono pediu saida
  | "revoked"; // numero trocou de dono / denuncia / bounce

export interface WhatsappOptInRecord {
  placeId: number; // id da vitrine (FoodPlace.id)
  businessId: string | null; // quando houver vinculo ENGINE_MENU_LINKS
  whatsappE164: string; // so digitos com 55, ex. "55719XXXXXXXX"
  status: WhatsappOptInStatus;
  verifiedAt: string | null; // ISO; posse do numero provada
  optInAt: string | null; // ISO; consentimento aceito
  optInTextVersion: string | null; // versao do texto aceito
  optInSource: string | null; // quem/como coletou
  revokedAt: string | null;
  revokeReason: string | null;
}

export const WHATSAPP_REVALIDATION_DAYS = 180;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Data ISO valida e nao-futura; qualquer outra coisa => null. */
function parsePastDate(value: string | null, now: Date): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time > now.getTime()) return null;
  return time;
}

/**
 * Unico portao entre registro e CTA. Retorna o numero E.164 somente se
 * TODAS as condicoes valerem; qualquer duvida => null (fail-closed).
 * `now` injetado para teste com relogio mockado.
 */
export function resolveVerifiedWhatsapp(
  record: WhatsappOptInRecord | null | undefined,
  expectedPlaceId: number,
  now: Date,
): string | null {
  if (!record || record.placeId !== expectedPlaceId) return null;
  if (record.status !== "verified_opt_in") return null;
  if (record.revokedAt !== null) return null;
  // Formato continua pre-filtro, nunca autorizacao; numero armazenado fora
  // do padrao nao libera nem e "corrigido" para exibicao.
  if (whatsappNumber(record.whatsappE164) !== record.whatsappE164) return null;
  if (!record.optInTextVersion) return null;
  const verifiedAt = parsePastDate(record.verifiedAt, now);
  const optInAt = parsePastDate(record.optInAt, now);
  if (verifiedAt === null || optInAt === null) return null;
  // Frescor: vencido volta a exigir reconfirmacao; a tela nao distingue
  // "vencido" de "nunca teve" — ambos sem CTA.
  if (now.getTime() - Math.max(verifiedAt, optInAt) > WHATSAPP_REVALIDATION_DAYS * DAY_MS) return null;
  return record.whatsappE164;
}
