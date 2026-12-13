// Política única de fetch das ferramentas (onda 19): toda chamada HTTP
// de tools/ nasce com timeout e com redirect recusado.
//
// Timeout: sem ele, um servidor que aceita a conexão e nunca responde
// pendura a ferramenta pra sempre — a sondagem de release tinha prazo
// total de 10 min, mas um único fetch travado nunca devolvia o controle
// pro laço conferir o prazo. Redirect: as ferramentas mandam credencial
// no header (Bearer do GitHub, apikey do Supabase, token de management);
// o fetch global segue redirect por padrão e um 3xx de um servidor
// comprometido/fora do contrato levaria a chamada — e o header — pra
// outro host. Quem precisa de redirect que o declare fora deste helper.
//
// boundedFetchInit devolve o init pronto pra qualquer implementação de
// fetch presente nas ferramentas (global/undici e node-fetch v3 das
// seeds): redirect sempre "error" (init do chamador NÃO sobrescreve) e
// signal com o timeout aplicado — combinado com o signal do chamador,
// quando ele existe, via AbortSignal.any (o primeiro a abortar vence).

export function boundedFetchInit(init = {}, timeoutMs) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error("timeoutMs must be a positive integer");
  }
  const { signal: callerSignal, ...rest } = init ?? {};
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = callerSignal
    ? AbortSignal.any([callerSignal, timeoutSignal])
    : timeoutSignal;
  return { ...rest, redirect: "error", signal };
}
