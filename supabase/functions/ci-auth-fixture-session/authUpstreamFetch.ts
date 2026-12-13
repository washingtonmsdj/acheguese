export const CI_AUTH_UPSTREAM_TIMEOUT_MS = 10_000;
// Sessão/erro do Auth são JSON pequenos; corpo acima disso é upstream
// comprometido ou quebrado, não resposta legítima para bufferizar.
export const CI_AUTH_UPSTREAM_MAX_RESPONSE_BYTES = 1024 * 1024;

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

export interface BoundedAuthFetch {
  fetch: typeof fetch;
  didTimeout(): boolean;
}

export class AuthUpstreamTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Auth upstream request timed out after ${timeoutMs}ms.`);
    this.name = "AuthUpstreamTimeoutError";
  }
}

export class AuthUpstreamResponseTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Auth upstream response exceeded ${maxBytes} bytes.`);
    this.name = "AuthUpstreamResponseTooLargeError";
  }
}

async function readBoundedBody(response: Response): Promise<Response> {
  if (!response.body || response.status === 204 || response.status === 304) {
    return response;
  }
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > CI_AUTH_UPSTREAM_MAX_RESPONSE_BYTES) {
    await response.body.cancel().catch(() => undefined);
    throw new AuthUpstreamResponseTooLargeError(
      CI_AUTH_UPSTREAM_MAX_RESPONSE_BYTES,
    );
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > CI_AUTH_UPSTREAM_MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new AuthUpstreamResponseTooLargeError(
        CI_AUTH_UPSTREAM_MAX_RESPONSE_BYTES,
      );
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new Response(bytes, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

export function createBoundedAuthFetch(
  timeoutMs = CI_AUTH_UPSTREAM_TIMEOUT_MS,
  fetchImpl: typeof fetch = fetch,
): BoundedAuthFetch {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 30_000) {
    throw new Error("Auth upstream timeout must be between 1ms and 30000ms.");
  }

  let timedOut = false;

  const boundedFetch = async (
    input: FetchInput,
    init?: FetchInit,
  ): Promise<Response> => {
    const controller = new AbortController();
    const inheritedSignal =
      init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const propagateAbort = () => controller.abort(inheritedSignal?.reason);

    if (inheritedSignal?.aborted) {
      propagateAbort();
    } else {
      inheritedSignal?.addEventListener("abort", propagateAbort, { once: true });
    }

    let requestTimedOut = false;
    const timer = setTimeout(() => {
      requestTimedOut = true;
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      // O corpo carrega senha do fixture e a chave anon: redirect nunca é
      // seguido (307/308 reenviaria o corpo ao destino), mesmo se o
      // chamador pedir follow. O teto de corpo é aplicado ainda sob o
      // timer, então upstream lento no corpo também estoura o timeout.
      const response = await fetchImpl(input, {
        ...init,
        redirect: "error",
        signal: controller.signal,
      });
      return await readBoundedBody(response);
    } catch (error) {
      if (requestTimedOut) {
        throw new AuthUpstreamTimeoutError(timeoutMs);
      }
      throw error;
    } finally {
      clearTimeout(timer);
      inheritedSignal?.removeEventListener("abort", propagateAbort);
    }
  };

  return {
    fetch: boundedFetch as typeof fetch,
    didTimeout: () => timedOut,
  };
}
