// Leitura de corpo de resposta HTTP com teto DURANTE a leitura, para as
// ferramentas de manutenção/release/seeds (Node). Antes da onda 18, os
// scripts de tools/ liam o corpo inteiro pra memória (response.text() /
// response.json() / response.arrayBuffer()) e, quando havia teto, ele era
// conferido DEPOIS da leitura — a mesma classe fechada no cliente (ondas
// 9/10/17), nas Edge Functions (11/12) e na API Node (13). Aqui o teto
// vale durante o stream: Content-Length declarado acima do teto recusa
// antes de ler, e o stream é cancelado no chunk que estoura.
//
// Suporta os dois corpos presentes nas ferramentas: web ReadableStream
// (fetch global/undici) e stream Node async-iterável (node-fetch v3).

function assertMaxBytes(maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new Error("maxBytes must be a positive integer");
  }
}

function overflowError(maxBytes) {
  return new Error(`Response body exceeds the ${maxBytes}-byte limit`);
}

function declaredLength(response) {
  const raw = response?.headers?.get?.("content-length");
  const value = raw == null ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

async function readChunksBounded(response, maxBytes, keepChunks) {
  const declared = declaredLength(response);
  if (declared != null && declared > maxBytes) {
    throw overflowError(maxBytes);
  }

  const body = response?.body ?? null;

  if (body && typeof body.getReader === "function") {
    const reader = body.getReader();
    const chunks = keepChunks ? [] : null;
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw overflowError(maxBytes);
      }
      if (chunks) chunks.push(value);
    }
    return { chunks, total };
  }

  if (body && typeof body[Symbol.asyncIterator] === "function") {
    const chunks = keepChunks ? [] : null;
    let total = 0;
    for await (const chunk of body) {
      const bytes =
        chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
      total += bytes.byteLength;
      if (total > maxBytes) {
        if (typeof body.destroy === "function") body.destroy();
        throw overflowError(maxBytes);
      }
      if (chunks) chunks.push(bytes);
    }
    return { chunks, total };
  }

  // Sem stream acessível (dublê de teste): só resta o text(), medido em
  // bytes e recusado acima do teto (nunca em resposta real: fetch de
  // verdade sempre expõe body stream, e o declarado já foi recusado
  // acima quando estouva).
  if (typeof response?.text === "function") {
    const text = await response.text();
    const bytes = new TextEncoder().encode(text);
    if (bytes.byteLength > maxBytes) throw overflowError(maxBytes);
    return { chunks: keepChunks ? [bytes] : null, total: bytes.byteLength };
  }

  return { chunks: keepChunks ? [] : null, total: 0 };
}

export async function readResponseTextBounded(response, maxBytes) {
  assertMaxBytes(maxBytes);
  const { chunks } = await readChunksBounded(response, maxBytes, true);
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // Decode só no fim: multibyte fatiado entre chunks decodifica íntegro.
  return new TextDecoder().decode(merged);
}

export async function readResponseJsonBounded(response, maxBytes) {
  const text = await readResponseTextBounded(response, maxBytes);
  return JSON.parse(text);
}

// Drena o corpo contando bytes, sem guardar nada (ex.: teste de carga,
// que só precisa consumir a resposta). Estouro cancela e lança.
export async function discardResponseBodyBounded(response, maxBytes) {
  assertMaxBytes(maxBytes);
  const { total } = await readChunksBounded(response, maxBytes, false);
  return total;
}
