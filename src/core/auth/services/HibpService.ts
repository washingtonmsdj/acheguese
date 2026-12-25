/**
 * 🔒 HIBP Service - Have I Been Pwned
 *
 * Verifica se uma senha foi exposta em vazamentos de dados conhecidos
 * usando a API k-Anonymity do HaveIBeenPwned.
 *
 * A senha NUNCA é enviada completa — apenas os primeiros 5 caracteres
 * do hash SHA-1 são transmitidos (k-Anonymity model). Após a checagem,
 * o hash completo e os buffers intermediários são zerados em memória
 * para reduzir o risco em caso de dumps/heap-inspection.
 *
 * @see https://haveibeenpwned.com/API/v3#PwnedPasswords
 */

/**
 * Sobrescreve o conteúdo de um TypedArray com zeros.
 * "Best-effort": não garante remoção do GC, mas reduz janela de exposição.
 */
function wipe(buffer: Uint8Array): void {
  try {
    buffer.fill(0);
  } catch {
    /* ignore */
  }
}

/**
 * Converte uma string para SHA-1 hex usando a Web Crypto API nativa.
 * O buffer de bytes de entrada é zerado antes do retorno.
 */
async function sha1(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-1", data);
  const hashBytes = new Uint8Array(hashBuffer);
  const hex = Array.from(hashBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  wipe(data);
  wipe(hashBytes);
  return hex;
}

import { fetchTextBounded } from "@/shared/utils/boundedJsonFetch";

export interface HibpCheckResult {
  isPwned: boolean;
  count: number;
}

export class HibpService {
  private static readonly API_URL = "https://api.pwnedpasswords.com/range/";
  private static readonly REQUEST_TIMEOUT_MS = 4_000;
  // Resposta range com padding fica muito abaixo disso; teto impede um
  // provedor comprometido de despejar corpo gigante na memória.
  private static readonly MAX_RESPONSE_BYTES = 512 * 1024;

  /**
   * Verifica se a senha aparece em vazamentos conhecidos.
   *
   * Usa k-Anonymity: envia apenas os primeiros 5 chars do hash SHA-1.
   * A comparação do sufixo é feita localmente — a senha nunca sai do dispositivo.
   * Ao final, o hash completo é descartado explicitamente.
   *
   * @returns { isPwned: boolean, count: number }
   *   - isPwned: true se a senha foi encontrada em algum vazamento
   *   - count: número de vezes que apareceu nos vazamentos
   */
  static async checkPassword(password: string): Promise<HibpCheckResult> {
    let hash = await sha1(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);

    try {
      // Fetch limitado: sem credenciais, sem seguir redirect (um 30x não
      // leva a chamada pra outra origem), timeout e teto de corpo.
      const response = await fetchTextBounded(`${this.API_URL}${prefix}`, {
        headers: { "Add-Padding": "true" },
        timeoutMs: this.REQUEST_TIMEOUT_MS,
        maxBytes: this.MAX_RESPONSE_BYTES,
      });

      if (!response.ok || response.text === null) {
        throw new Error(`HIBP API error: ${response.status}`);
      }

      // Erro != vazio: um 200 com corpo vazio/malformado (proxy, HTML de
      // erro, truncamento) nao prova senha limpa. Toda linha nao vazia tem
      // de ser `SUFFIX35:count` e precisa existir ao menos uma; qualquer
      // desvio rejeita para o caller marcar a checagem como indisponivel,
      // nunca como verificada-limpa. Count 0 e o padding legitimo do HIBP.
      const lines = response.text.split(/\r?\n/).filter((line) => line.length > 0);
      if (lines.length === 0) {
        throw new Error("HIBP API error: empty range response");
      }

      let matchedCount = 0;
      for (const line of lines) {
        const match = /^([0-9A-F]{35}):(\d+)$/.exec(line);
        if (!match) {
          throw new Error("HIBP API error: malformed range response");
        }
        if (match[1] !== suffix) continue;
        matchedCount = Math.max(matchedCount, Number.parseInt(match[2], 10));
      }

      return matchedCount >= 1
        ? { isPwned: true, count: matchedCount }
        : { isPwned: false, count: 0 };
    } finally {
      // Descarta a referência ao hash completo (best-effort).
      hash = "";
    }
  }
}
