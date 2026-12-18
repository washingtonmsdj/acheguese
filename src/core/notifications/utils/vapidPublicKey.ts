/**
 * Chave pública VAPID (applicationServerKey) — juiz único do cliente.
 *
 * A Edge Function `get-push-config` devolve a chave como string; antes, o
 * PushService só conferia "string não vazia" e passava o valor cru ao
 * `pushManager.subscribe`. Chave demo/placeholder, truncada, com espaços
 * internos ou de outro formato (ex.: base64 padrão com `+`/`/`) morria no
 * erro opaco do navegador (InvalidAccessError/InvalidCharacterError em
 * inglês), indistinguível de falha do aparelho — e a permissão já tinha
 * sido pedida ao usuário.
 *
 * Contrato Web Push (RFC 8292): a chave é o ponto P-256 não comprimido,
 * 65 bytes com primeiro byte 0x04, codificado em base64url (padding
 * opcional). Fora disso é configuração inválida do servidor: retorna
 * null e o chamador falha fechado, sem chamar o pushManager.
 */

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+={0,2}$/;

export function decodeVapidPublicKey(value: unknown): Uint8Array | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || !BASE64URL_PATTERN.test(trimmed)) return null;

  const unpadded = trimmed.replace(/=+$/, "");
  // Comprimento base64 válido nunca é 1 mod 4.
  if (unpadded.length % 4 === 1) return null;

  const padding = "=".repeat((4 - (unpadded.length % 4)) % 4);
  const base64 = (unpadded + padding).replace(/-/g, "+").replace(/_/g, "/");

  let raw: string;
  try {
    raw = atob(base64);
  } catch {
    return null;
  }

  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  // Ponto P-256 não comprimido: 0x04 || X(32) || Y(32).
  if (bytes.length !== 65 || bytes[0] !== 0x04) return null;
  return bytes;
}
