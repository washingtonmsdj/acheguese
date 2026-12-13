import type { SourceType } from "@/core/mobility/constants";
import type { RideRequest } from "@/core/mobility/types/types";
import { isDeliveryRideOfSource } from "./deliverySourceFilter";

/**
 * Portao das acoes de escrita do useDelivery (cancelar, confirmar
 * coleta, iniciar rota, confirmar entrega, registrar falha).
 *
 * A onda entregas-1 fechou a LEITURA por origem (lista e entrega
 * ativa recortadas por source_type/source_id), mas as acoes seguiam
 * executando sobre qualquer rideId recebido: um id velho de outro
 * contexto (empresa trocou, lista de gastronomia aberta na mesma
 * sessao, estado assincrono) cancelava/confirmava a entrega de
 * outro contexto. Este puro decide o bloqueio ANTES da mutacao:
 *
 * - corrida inexistente (ou leitura falhou e devolveu null) ->
 *   bloqueia: nao se age sobre o que nao se conseguiu conferir.
 * - corrida que nao e entrega (motoboy) desta origem -> bloqueia.
 * - entrega desta origem -> libera (null).
 *
 * As mensagens sao as exibidas ao usuario; nada aqui chama servico.
 */

export const DELIVERY_ACTION_NOT_FOUND_MESSAGE = "Entrega nao encontrada.";
export const DELIVERY_ACTION_WRONG_SOURCE_MESSAGE =
  "Esta entrega nao pertence a este contexto.";

export function resolveDeliveryActionBlock(
  ride: Pick<RideRequest, "ride_mode" | "source_type" | "source_id"> | null | undefined,
  sourceType: SourceType,
  sourceId?: string,
): string | null {
  if (!ride) return DELIVERY_ACTION_NOT_FOUND_MESSAGE;
  if (!isDeliveryRideOfSource(ride, sourceType, sourceId)) {
    return DELIVERY_ACTION_WRONG_SOURCE_MESSAGE;
  }
  return null;
}

export const DELIVERY_CREATE_WRONG_SOURCE_MESSAGE =
  "A origem da entrega nao corresponde ao contexto.";

/**
 * Portao de origem da CRIACAO (onda entregas-7), exposta pelo
 * useMotoboy como requestDelivery.
 *
 * A leitura (onda 1) e as acoes sobre corrida existente (onda 6)
 * usam a origem declarada no hook, mas o createDelivery recebia
 * sourceType/sourceId do PAYLOAD do chamador e gravava crus: um
 * payload divergente do contexto do hook criava a entrega sob a
 * origem de OUTRO contexto — ela nem aparecia na lista deste hook
 * (recortada pela origem dele) e caia na lista/tracking (e no
 * vinculo pedido<->entrega) do contexto alheio.
 *
 * Regra: a origem do payload tem de ser EXATAMENTE a origem
 * declarada no hook (tipo igual; id igual, com string vazia/ausente
 * valendo ausencia dos dois lados). O chamador real
 * (CreateDeliveryModal) ja nasce assim: passa as mesmas props pro
 * hook e pro payload. Divergiu -> bloqueia antes de cotar/criar.
 */
function normalizeContextId(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function resolveDeliveryCreateBlock(
  payloadSourceType: SourceType,
  payloadSourceId: string | null | undefined,
  hookSourceType: SourceType,
  hookSourceId?: string | null,
): string | null {
  if (payloadSourceType !== hookSourceType) {
    return DELIVERY_CREATE_WRONG_SOURCE_MESSAGE;
  }
  if (normalizeContextId(payloadSourceId) !== normalizeContextId(hookSourceId)) {
    return DELIVERY_CREATE_WRONG_SOURCE_MESSAGE;
  }
  return null;
}

export const DELIVERY_CREATE_WRONG_AUTHORIZATION_MESSAGE =
  "A autorizacao da entrega nao corresponde ao contexto.";

/**
 * Portao da AUTORIDADE da criacao (onda entregas-8): o
 * authorizationSourceId do payload.
 *
 * O broker (mobility-create-rpc) trata o authorizationSourceId como
 * a AUTORIDADE da criacao: para business/gastronomy ele resolve a
 * empresa que o usuario gerencia (e o entitlement dela) a partir
 * dele, separado da origem (sourceId = orders.id na entrega de
 * pedido; sourceId = business.id na avulsa). Ate a onda 7 o cliente
 * nao conferia esse campo contra contexto nenhum: um payload com a
 * autoridade de OUTRO contexto (empresa trocada na mesma sessao,
 * estado velho, chamador montando o payload a mao) era repassado
 * cru — a entrega nascia sob a autoridade alheia ou morria no
 * broker com erro cru em ingles, e o broker nao tem como saber em
 * qual contexto a tela estava.
 *
 * Decisao de contrato (a mesma da origem, ondas 6/7): a autoridade
 * e declarada UMA vez, no hook (useDelivery/useMotoboy), quando o
 * contexto a conhece — fluxo de pedido de gastronomia/empresa, em
 * que sourceId e o pedido e a autoridade e a empresa. Declarada:
 *
 * - payload que repete a MESMA autoridade -> libera;
 * - payload com autoridade DIFERENTE -> bloqueia antes de cotar;
 * - payload SEM autoridade -> libera, e o hook preenche com a
 *   declarada (resolveEffectiveAuthorizationSourceId): sem isso o
 *   fallback do broker (authorizationSourceId ?? sourceId) usaria
 *   o id do PEDIDO como autoridade e a criacao morreria la.
 *
 * Sem autoridade declarada no hook, NAO ha bloqueio: os fluxos
 * legitimos de hoje nao a declaram (avulsa da empresa via
 * CreateDeliveryModal, em que o fallback do broker cai no proprio
 * sourceId = empresa; passageiro, em que o broker ignora o campo)
 * e o cliente nao tem como distinguir autoridade legitima de
 * contexto alheio sem a declaracao. A autorizacao de verdade
 * (usuario gerencia a empresa? plano permite?) segue no broker.
 */
export function resolveDeliveryAuthorizationBlock(
  payloadAuthorizationSourceId: string | null | undefined,
  hookAuthorizationSourceId?: string | null,
): string | null {
  const hookAuthorization = normalizeContextId(hookAuthorizationSourceId);
  if (!hookAuthorization) return null;
  const payloadAuthorization = normalizeContextId(payloadAuthorizationSourceId);
  if (payloadAuthorization && payloadAuthorization !== hookAuthorization) {
    return DELIVERY_CREATE_WRONG_AUTHORIZATION_MESSAGE;
  }
  return null;
}

/**
 * Autoridade efetiva enviada ao servico: a do payload quando ela
 * veio (e ja passou no portao); na ausencia dela, a declarada no
 * hook. Nenhuma dos dois lados -> undefined (o broker aplica o
 * fallback dele, authorizationSourceId ?? sourceId).
 */
export function resolveEffectiveAuthorizationSourceId(
  payloadAuthorizationSourceId: string | null | undefined,
  hookAuthorizationSourceId?: string | null,
): string | undefined {
  return (
    normalizeContextId(payloadAuthorizationSourceId) ??
    normalizeContextId(hookAuthorizationSourceId) ??
    undefined
  );
}
