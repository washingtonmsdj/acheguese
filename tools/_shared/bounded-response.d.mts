// Tipos do helper de leitura limitada usado pelas ferramentas .ts
// (implementação única em bounded-response.mjs).
export declare function readResponseTextBounded(
  response: Response,
  maxBytes: number,
): Promise<string>;

export declare function readResponseJsonBounded<T = unknown>(
  response: Response,
  maxBytes: number,
): Promise<T>;

export declare function discardResponseBodyBounded(
  response: Response,
  maxBytes: number,
): Promise<number>;
