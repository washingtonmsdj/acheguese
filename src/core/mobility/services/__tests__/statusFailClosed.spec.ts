import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  normalizeEtaResponse,
  normalizeRouteResponse,
} from "@/core/routing/services/RoutingService";
import { normalizeRidePrice } from "../ridePrice";
import { aggregateCompletedRideSessions } from "../driverActivityAggregates";
import { getPaymentMethodLabel } from "@/shared/types/global.constants";
import {
  isPaymentMethodSelected,
  normalizePaymentMethodSelection,
  togglePaymentMethodSelection,
} from "@/core/business/constants/paymentMethods";
import {
  hasSpecialty,
  normalizeSpecialties,
} from "@/core/business/constants/specialties";
import { resolveChatMessageRow } from "../chatMessage";
import { resolveDriverDataRecord } from "../driverDataRecord";
import { toRideRequestContract } from "../RideRequestContractMapper";
import {
  normalizeFinancialStatus,
  normalizeLogisticsStatus,
} from "../../delivery/services/OrderDeliverySSOTService";
import { normalizeGastronomyStatus } from "@/core/verticals/gastronomy/hooks/useGastronomyStatus";

const ride = (status: string, coords: Record<string, unknown> = {}) =>
  toRideRequestContract({
    id: "r1", passenger_profile_id: "p1", driver_profile_id: null,
    source_id: null, ride_mode: "ride", origin: "A", destination: "B",
    origin_lat: 0, origin_lng: 0, destination_lat: 0, destination_lng: 0,
    status, suggested_price: null, final_price: null,
    driver_assigned_at: null, passenger_boarded_at: null,
    payment_method: null, departure_time: null, observation: null,
    driver_accepted_at: null, started_at: null, completed_at: null,
    passenger_confirmed_at: null, cancelled_at: null,
    created_at: "2026-01-01", updated_at: "2026-01-01", ...coords,
  } as never);

describe("status fail-closed (mappers onda8)", () => {
  it("corrida: desconhecido/nulo vira failed, nunca requested aberto", () => {
    expect(ride("inventado").status).toBe("failed");
    expect(ride("").status).toBe("failed");
    expect(ride("requested").status).toBe("requested");
    expect(ride("pending").status).toBe("requested"); // alias legado
    expect(ride("cancelled").status).toBe("cancelled");
  });
  it("pedido: logística desconhecida failed, financeiro nunca pago", () => {
    expect(normalizeLogisticsStatus("inventado")).toBe("failed");
    expect(normalizeLogisticsStatus(null)).toBe("failed");
    expect(normalizeLogisticsStatus("preparing")).toBe("preparing");
    expect(normalizeFinancialStatus("inventado")).toBe("pending_payment");
    expect(normalizeFinancialStatus(undefined)).toBe("pending_payment");
    expect(normalizeFinancialStatus("paid")).toBe("paid");
  });
  it("gastronomia: desconhecido nunca active", () => {
    expect(normalizeGastronomyStatus("inventado")).toBe("inactive");
    expect(normalizeGastronomyStatus(null)).toBe("inactive");
    expect(normalizeGastronomyStatus("active")).toBe("active");
  });
});

import {
  assertDeliveryMode,
  assertPaymentMode,
  parseFinancialBreakdown,
  parseOrderItem,
  parseOrderRecord,
} from "../../delivery/services/OrderDeliverySSOTService";

describe("dinheiro fail-closed na leitura (pagamentos/mappers onda9)", () => {
  const breakdown = {
    items_total: "100.00", delivery_fee: 10, discount_total: 5,
    order_total: 105, platform_fee_amount: null,
    merchant_net_amount: null, courier_amount: null,
  };
  it("breakdown valido (DECIMAL string) passa normalizado", () => {
    expect(parseFinancialBreakdown(breakdown).order_total).toBe(105);
  });
  it("null/texto/negativo/3 casas nao viram R$ 0 silencioso", () => {
    for (const bad of [null, undefined, "", "abc", -1, 10.999, Number.NaN]) {
      expect(() =>
        parseFinancialBreakdown({ ...breakdown, order_total: bad }),
      ).toThrow(/corrompido/);
    }
  });
  it("order_total divergente e split divergente sao rejeitados", () => {
    expect(() =>
      parseFinancialBreakdown({ ...breakdown, order_total: 999 }),
    ).toThrow(/divergente/);
    expect(() =>
      parseFinancialBreakdown({
        ...breakdown, platform_fee_amount: 10,
        merchant_net_amount: 90, courier_amount: 10,
      }),
    ).toThrow(/split/);
    expect(() =>
      parseFinancialBreakdown({ ...breakdown, courier_amount: 200 }),
    ).toThrow(/supera/);
  });
  const item = {
    id: "i1", order_id: "o1", name: "Pizza", quantity: 2,
    unit_price: "50.00", addons_total: 10, line_total: 110,
    item_snapshot: { addons: [] }, metadata: {},
    created_at: "2026-01-01", updated_at: "2026-01-01",
  };
  it("item valido passa; quantity fracionaria e line_total divergente nao", () => {
    expect(parseOrderItem(item).line_total).toBe(110);
    expect(() => parseOrderItem({ ...item, quantity: 1.5 })).toThrow(/quantity/);
    expect(() => parseOrderItem({ ...item, quantity: 0 })).toThrow(/quantity/);
    expect(() => parseOrderItem({ ...item, line_total: 100 })).toThrow(/line_total/);
    expect(() => parseOrderItem({ ...item, unit_price: null })).toThrow(/corrompido/);
  });
  it("payment/delivery mode desconhecido nao passa como cast cru", () => {
    expect(assertPaymentMode("direct_to_merchant")).toBe("direct_to_merchant");
    expect(() => assertPaymentMode("inventado")).toThrow(/payment_mode/);
    expect(() => assertPaymentMode(null)).toThrow(/payment_mode/);
    expect(assertDeliveryMode("merchant_own_fleet")).toBe("merchant_own_fleet");
    expect(() => assertDeliveryMode("teleporte")).toThrow(/delivery_mode/);
  });
});

describe("items_total x soma dos itens (pagamentos/mappers onda10)", () => {
  const row = {
    id: "o1", customer_profile_id: "c1", merchant_profile_id: "m1",
    source_type: "gastronomy", payment_mode: "direct_to_merchant",
    delivery_mode: "merchant_own_fleet",
    logistics_status: "preparing", financial_status: "pending_payment",
    items_total: 110, delivery_fee: 10, discount_total: 0, order_total: 120,
    platform_fee_amount: null, merchant_net_amount: null, courier_amount: null,
    created_at: "2026-01-01", updated_at: "2026-01-01",
  };
  const item = parseOrderItem({
    id: "i1", order_id: "o1", name: "Pizza", quantity: 2,
    unit_price: 50, addons_total: 10, line_total: 110,
    item_snapshot: { addons: [] }, metadata: {},
    created_at: "2026-01-01", updated_at: "2026-01-01",
  });
  it("soma fechando passa; divergente e erro explicito", () => {
    expect(parseOrderRecord(row, [item]).financial_breakdown.items_total).toBe(110);
    expect(() => parseOrderRecord({ ...row, items_total: 100, order_total: 110 }, [item]))
      .toThrow(/soma dos line_total/);
  });
});

// ============================================================================
// Blocos compostos na onda-pc-1 (frente corridas): a spec cumulativa da lane
// de mobilidade (ondas 17/19/23/27/29/33/37/39) nao tinha entrado na
// integracao final; os blocos abaixo sao os dessas ondas, compostos sobre o
// estado atual da main. Divergencia registrada na onda19: a fiacao de preco
// da main usa o SSOT parseFareMoney (fareMoney.ts), mais estrito que o
// normalizeRidePrice da lane — o teste de fiacao prova a barreira vigente.
// ============================================================================
describe("ETA/rota fail-closed (onda17)", () => {
  it("ETA NaN/negativo/infinito é recusado, válido arredonda", () => {
    expect(() => normalizeEtaResponse({ distanceMeters: Number.NaN, durationSeconds: 60 } as never)).toThrow();
    expect(() => normalizeEtaResponse({ distanceMeters: 1000, durationSeconds: -5 } as never)).toThrow();
    expect(() => normalizeEtaResponse({ distanceMeters: Infinity, durationSeconds: 60 } as never)).toThrow();
    expect(normalizeEtaResponse({ distanceMeters: 1500.4, durationSeconds: 61.6 } as never))
      .toMatchObject({ distanceMeters: 1500, durationSeconds: 62 });
    expect(normalizeEtaResponse({ distanceMeters: 0, durationSeconds: 0 } as never))
      .toMatchObject({ distanceMeters: 0, durationSeconds: 0 });
  });
  it("rota/leg inválido é recusado", () => {
    const rota = (d: number) => ({ routes: [{ distanceMeters: d, durationSeconds: 60, legs: [{ distanceMeters: 10, durationSeconds: 5 }] }] }) as never;
    expect(() => normalizeRouteResponse(rota(Number.NaN))).toThrow();
    expect(() => normalizeRouteResponse(rota(-1))).toThrow();
    expect(normalizeRouteResponse(rota(2000.6)).routes[0].distanceMeters).toBe(2001);
  });
});


describe("preço/rating/tracking fail-closed (mobilidade corridas/entregas)", () => {
  it("quote: preço negativo/NaN não vira tarifa no contrato", () => {
    const neg = ride("requested", { suggested_price: -50, final_price: -1 });
    expect(neg.suggested_price).toBeUndefined();
    expect(neg.estimated_price).toBeUndefined();
    expect(neg.final_price).toBeUndefined();
    const nan = ride("requested", { suggested_price: Number.NaN });
    expect(nan.suggested_price).toBeUndefined();
    const ok = ride("requested", { suggested_price: 25.5, final_price: 30 });
    expect(ok.suggested_price).toBe(25.5);
    expect(ok.final_price).toBe(30);
    const zero = ride("requested", { suggested_price: 0 });
    expect(zero.suggested_price).toBe(0); // corrida gratuita real segue 0
  });
  it("puro normalizeRidePrice: faixa e tipos", () => {
    expect(normalizeRidePrice(10)).toBe(10);
    expect(normalizeRidePrice("12.5")).toBe(12.5);
    expect(normalizeRidePrice(-0.01)).toBeNull();
    expect(normalizeRidePrice(Number.POSITIVE_INFINITY)).toBeNull();
    expect(normalizeRidePrice(null)).toBeNull();
    expect(normalizeRidePrice("abc")).toBeNull();
  });
  it("fiação: ofertas, ganhos, histórico, rating e tracking usam a barreira", () => {
    // Composicao onda-pc-1: na main a barreira de preco vigente e o SSOT
    // parseFareMoney (fareMoney.ts) — finito >= 0, DECIMAL com no maximo 2
    // casas — aplicado nos mesmos pontos em que a lane ligou o
    // normalizeRidePrice. A intencao (nenhum preco cru/negativo/NaN) e a
    // mesma; a fiacao provada e a da main.
    const offer = readFileSync("src/core/mobility/services/MobilityOfferService.ts", "utf8");
    expect(offer).not.toContain("suggestedPrice: ride.suggested_price,");
    expect(offer).toContain("parseFareMoney(ride.suggested_price)");
    for (const f of [
      "src/core/mobility/services/DriverEarningsReadService.ts",
      "src/core/mobility/services/DriverRideHistoryReadService.ts",
    ]) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("parseFareMoney(row.final_price)");
      expect(src).not.toContain("nullableNumber(row.final_price)");
    }
    const rating = readFileSync("src/core/mobility/services/RideRatingService.ts", "utf8");
    expect(rating).toContain("normalizeDriverRating(summary.average_rating)");
    expect(rating).not.toContain("Number(summary.average_rating) || 0");
    const tracking = readFileSync("src/core/mobility/services/RideTrackingAccessService.ts", "utf8");
    expect(tracking).toContain("Math.abs(raw.latitude) > 90");
    expect(tracking).toContain("Math.abs(raw.longitude) > 180");
  });
});


describe("agregados de atividade do motorista (onda23)", () => {
  const now = new Date("2026-06-15T12:00:00");
  it("puro aggregateCompletedRideSessions: corrida curta conta, média não infla", () => {
    const agg = aggregateCompletedRideSessions([
      { started_at: "2026-06-15T10:00:00", completed_at: "2026-06-15T10:30:00" }, // 30 min
      { started_at: "2026-06-15T11:00:00", completed_at: "2026-06-15T11:00:30" }, // <1 min -> 0
    ], now);
    expect(agg.completedRideCount).toBe(2);
    expect(agg.completedRideMinutesTotal).toBe(30);
    expect(agg.averageCompletedRideMinutes).toBe(15);
    expect(agg.completedRideMinutesToday).toBe(30);
  });
  it("puro: intervalo invertido conta a corrida com 0 min, nunca some nem subtrai", () => {
    const agg = aggregateCompletedRideSessions([
      { started_at: "2026-06-15T10:30:00", completed_at: "2026-06-15T10:00:00" },
    ], now);
    expect(agg.completedRideCount).toBe(1);
    expect(agg.completedRideMinutesTotal).toBe(0);
  });
  it("puro: datas inválidas/ausentes não contam nem quebram as janelas", () => {
    const agg = aggregateCompletedRideSessions([
      { started_at: "lixo", completed_at: "2026-06-15T10:00:00" },
      { started_at: null, completed_at: null },
      { started_at: "2026-05-20T09:00:00", completed_at: "2026-05-20T09:20:00" }, // mês passado: 20 min
      { started_at: "2026-06-10T09:00:00", completed_at: "2026-06-10T09:10:00" }, // semana, fora de hoje: 10 min
    ], now);
    expect(agg.completedRideCount).toBe(2);
    expect(agg.completedRideMinutesTotal).toBe(30);
    expect(agg.completedRideMinutesThisMonth).toBe(10);
    expect(agg.completedRideMinutesThisWeek).toBe(10);
    expect(agg.completedRideMinutesToday).toBe(0);
  });
  it("fiação: serviço usa o agregador puro e pagina sem LIMIT silencioso", () => {
    const svc = readFileSync("src/core/mobility/services/DriverActivityStatsService.ts", "utf8");
    expect(svc).toContain("aggregateCompletedRideSessions(rides)");
    expect(svc).toContain(".range(from, from + DRIVER_ACTIVITY_SESSION_PAGE_SIZE - 1)");
    expect(svc).not.toContain("DRIVER_ACTIVITY_SESSION_LIMIT");
    expect(svc).not.toContain(".limit(DRIVER_ACTIVITY_SESSION");
    expect(svc).not.toContain("duration) => duration > 0");
  });
});


describe("exibicao de trust do motorista fail-closed (onda27)", () => {
  it("fiação: layouts passam o risk pela barreira antes de rotular", () => {
    const ridesLayout = readFileSync(
      "src/core/mobility/components/driver/DriverRidesLayout.tsx", "utf8");
    expect(ridesLayout).toContain(
      'from "@/core/mobility/services/trustDecision"');
    expect(ridesLayout).toContain(
      "normalizeTrustRiskLevel(ride?.passenger_trust_risk_level)");
    // Desconhecido/sujo = sem selo, nunca a string crua como rotulo
    expect(ridesLayout).not.toContain("?? risk");

    const deliveriesLayout = readFileSync(
      "src/core/mobility/components/driver/DriverDeliveriesLayout.tsx",
      "utf8");
    expect(deliveriesLayout).toContain(
      'from "@/core/mobility/services/trustDecision"');
    expect(deliveriesLayout).toContain(
      "normalizeTrustRiskLevel(delivery?.customer_trust_risk_level)");
    expect(deliveriesLayout).not.toContain("?? risk");
  });
  it("fiação: lista de corridas devolve so nivel provado e renderiza so o mapa", () => {
    const list = readFileSync(
      "src/core/mobility/components/driver/DriverRidesList.tsx", "utf8");
    expect(list).toContain(
      'from "@/core/mobility/services/trustDecision"');
    expect(list).toContain("normalizeTrustRiskLevel(raw)");
    expect(list).toContain("): TrustRiskLevel | null {");
    // O render usa so o mapa de rotulos; a string crua nao e fallback
    expect(list).not.toContain("?? trustRisk");
  });
  it("apresentação preservada: rotulos PT dos niveis provados seguem nos mapas locais", () => {
    const ridesLayout = readFileSync(
      "src/core/mobility/components/driver/DriverRidesLayout.tsx", "utf8");
    expect(ridesLayout).toContain('watchlist: "Passageiro em observacao"');
    expect(ridesLayout).toContain('critical: "Revisao admin"');
    const deliveriesLayout = readFileSync(
      "src/core/mobility/components/driver/DriverDeliveriesLayout.tsx",
      "utf8");
    expect(deliveriesLayout).toContain('watchlist: "Cliente em observacao"');
    const list = readFileSync(
      "src/core/mobility/components/driver/DriverRidesList.tsx", "utf8");
    expect(list).toContain('watchlist: "Observacao"');
    expect(list).toContain('restricted: "Prioridade reduzida"');
  });
});


describe("rotulo de pagamento do passageiro fail-closed (onda29)", () => {
  it("puro: metodos do contrato viram o rotulo PT provado", () => {
    expect(getPaymentMethodLabel("pix")).toBe("Pix");
    expect(getPaymentMethodLabel("dinheiro")).toBe("Dinheiro");
    expect(getPaymentMethodLabel("cartao")).toBe("Cartão");
    expect(getPaymentMethodLabel("credito")).toBe("Crédito");
    expect(getPaymentMethodLabel("debito")).toBe("Débito");
  });
  it("puro: aliases de compatibilidade seguem rotulados", () => {
    expect(getPaymentMethodLabel("cash")).toBe("Dinheiro");
    expect(getPaymentMethodLabel("card_on_delivery")).toBe("Cartão na entrega");
    expect(getPaymentMethodLabel("payment_link")).toBe("Link de pagamento");
    expect(getPaymentMethodLabel("link")).toBe("Link de pagamento");
  });
  it("puro: normalizacao de caixa/espacos antes de julgar", () => {
    expect(getPaymentMethodLabel(" PIX ")).toBe("Pix");
    expect(getPaymentMethodLabel("Cash")).toBe("Dinheiro");
  });
  it("puro: fora do contrato/vazio vira ausencia (null), nunca a string crua", () => {
    expect(getPaymentMethodLabel("vale-transporte")).toBeNull();
    expect(getPaymentMethodLabel("bitcoin")).toBeNull();
    expect(getPaymentMethodLabel("pix2")).toBeNull();
    expect(getPaymentMethodLabel("")).toBeNull();
    expect(getPaymentMethodLabel("   ")).toBeNull();
  });
  it("fiação: SSOT compartilhado nao tem a string crua como fallback", () => {
    const ssot = readFileSync("src/shared/types/global.constants.ts", "utf8");
    expect(ssot).toContain(
      "export function getPaymentMethodLabel(method: string): string | null {");
    expect(ssot).toContain("PAYMENT_METHOD_COMPATIBILITY_LABELS[normalized] ?? null");
    expect(ssot).not.toContain("?? method");
    expect(ssot).not.toContain("if (!normalized) return method;");
  });
  it("fiação: historico do passageiro so renderiza rotulo provado", () => {
    const history = readFileSync(
      "src/modules/mobility/components/passenger/PassengerRideHistory.tsx", "utf8");
    expect(history).toContain("const paymentMethodLabel = ride.payment_method");
    expect(history).toContain("{paymentMethodLabel ? (");
    expect(history).not.toContain("{getPaymentMethodLabel(ride.payment_method)}");
  });
  it("fiação: RideInfo ja trata ausencia (null) sem renderizar selo", () => {
    const info = readFileSync(
      "src/modules/mobility/components/passenger/ride-card/RideInfo.tsx", "utf8");
    expect(info).toContain("paymentMethodLabel !== null");
    expect(info).toContain("{paymentMethodLabel ? (");
  });
});


describe("selecao de pagamento e especialidades normalizada (onda33)", () => {
  // Candidato registrado na onda32: os demais seletores de edicao de
  // empresas comparavam a selecao crua exata. PaymentMethodsSelector:
  // metodo gravado como rotulo (criar/editar grava rotulos) nao aparecia
  // marcado, o toggle adicionava o id AO LADO do rotulo (duplicado), o
  // rotulo era classificado como "personalizado" e o resumo contava a
  // duplicada. SpecialtiesEditor: sugestao ja adicionada continuava
  // oferecida (clicar duplicava), duplicada por caixa/acentos passava e
  // vazia contava no limite. Correcao no SSOT, mesmo contrato aberto das
  // ondas 30-32: pagamento canoniza o provado (id ou rotulo) pro id e
  // preserva o personalizado declarado; especialidade e tag livre —
  // deduplica por chave sem caixa/espacos/acentos, preserva a primeira
  // forma declarada e descarta vazio.
  it("pagamento: selecao gravada como rotulo/variante canoniza pro id", () => {
    expect(normalizePaymentMethodSelection(["PIX"])).toEqual(["pix"]);
    expect(normalizePaymentMethodSelection([" Cartão de Crédito ", "DINHEIRO"])).toEqual(["credito", "dinheiro"]);
    expect(normalizePaymentMethodSelection(["vale refeição"])).toEqual(["vale-refeicao"]);
  });
  it("pagamento: id + rotulo do mesmo metodo deduplicam num id so", () => {
    expect(normalizePaymentMethodSelection(["pix", "PIX", " pix "])).toEqual(["pix"]);
    expect(normalizePaymentMethodSelection(["debito", "Cartão de Débito"])).toEqual(["debito"]);
  });
  it("pagamento: personalizado declarado e preservado, sem duplicar", () => {
    expect(normalizePaymentMethodSelection(["Cheque", " cheque "])).toEqual(["Cheque"]);
    expect(normalizePaymentMethodSelection(["  Fiado  "])).toEqual(["Fiado"]);
  });
  it("pagamento: vazio some e a ordem de primeira aparicao e preservada", () => {
    expect(normalizePaymentMethodSelection(["", "   ", "dinheiro", "pix"])).toEqual(["dinheiro", "pix"]);
    expect(normalizePaymentMethodSelection([])).toEqual([]);
  });
  it("pagamento: isSelected enxerga rotulo/variante gravados", () => {
    expect(isPaymentMethodSelected(["PIX"], "pix")).toBe(true);
    expect(isPaymentMethodSelected([" Cartão de Crédito "], "credito")).toBe(true);
    expect(isPaymentMethodSelected(["dinheiro"], "pix")).toBe(false);
    expect(isPaymentMethodSelected([], "pix")).toBe(false);
  });
  it("pagamento: toggle sobre rotulo DESMARCA (nao adiciona o id ao lado)", () => {
    expect(togglePaymentMethodSelection(["PIX"], "pix")).toEqual([]);
    expect(togglePaymentMethodSelection(["pix", "PIX"], "pix")).toEqual([]);
  });
  it("pagamento: toggle de nao-selecionado adiciona o id uma vez so, ja normalizado", () => {
    expect(togglePaymentMethodSelection([], "pix")).toEqual(["pix"]);
    expect(togglePaymentMethodSelection(["Cheque"], "pix")).toEqual(["Cheque", "pix"]);
    expect(togglePaymentMethodSelection(["Dinheiro"], "pix")).toEqual(["dinheiro", "pix"]);
  });
  it("especialidades: duplicadas por caixa/espacos/acentos deduplicam na primeira forma", () => {
    expect(normalizeSpecialties(["Acarajé", " acaraje ", "ACARAJÉ"])).toEqual(["Acarajé"]);
    expect(normalizeSpecialties(["Pizza", "pizza"])).toEqual(["Pizza"]);
    expect(normalizeSpecialties(["  Moqueca  "])).toEqual(["Moqueca"]);
  });
  it("especialidades: vazio some e a ordem de primeira aparicao e preservada", () => {
    expect(normalizeSpecialties(["", "   ", "Sushi", "Pizza"])).toEqual(["Sushi", "Pizza"]);
    expect(normalizeSpecialties([])).toEqual([]);
  });
  it("especialidades: hasSpecialty enxerga variante ja adicionada (sugestao nao reoferece)", () => {
    expect(hasSpecialty(["acaraje"], "Acarajé")).toBe(true);
    expect(hasSpecialty([" Pizza "], "pizza")).toBe(true);
    expect(hasSpecialty(["Sushi"], "Pizza")).toBe(false);
    expect(hasSpecialty([], "Pizza")).toBe(false);
    expect(hasSpecialty(["Pizza"], "   ")).toBe(false);
  });
  it("fiação: PaymentMethodsSelector nao compara a selecao crua com o id", () => {
    const selector = readFileSync(
      "src/core/business/components/settings/PaymentMethodsSelector.tsx", "utf8");
    expect(selector).toContain("normalizePaymentMethodSelection");
    expect(selector).toContain("togglePaymentMethodSelection");
    expect(selector).not.toContain("selected.includes(");
  });
  it("fiação: SpecialtiesEditor nao compara a lista crua", () => {
    const editor = readFileSync(
      "src/core/business/components/settings/SpecialtiesEditor.tsx", "utf8");
    expect(editor).toContain("normalizeSpecialties");
    expect(editor).toContain("hasSpecialty");
    expect(editor).not.toContain("specialties.includes(");
  });
  it("fiação: barrel de constantes exporta os puros da onda33", () => {
    const barrel = readFileSync("src/core/business/constants/index.ts", "utf8");
    expect(barrel).toContain("normalizePaymentMethodSelection");
    expect(barrel).toContain("togglePaymentMethodSelection");
    expect(barrel).toContain("normalizeSpecialties");
    expect(barrel).toContain("hasSpecialty");
  });
});


describe("chat de corrida realtime fail-closed (onda37)", () => {
  // Superficie registrada na onda36: ChatService.subscribeToMessages
  // entregava a linha crua do realtime pra UI com cast integral —
  // onMessage(row as unknown as ChatMessage). O payload do realtime e um
  // registro sem tipo (RealtimeRow): id nao-string virava a chave de
  // dedupe do mergeMessages (Map por message.id) e a key do React,
  // sender_profile_id nao provado decidia o lado da bolha em silencio,
  // message nao-string era renderizado verbatim (objeto quebra o render,
  // null vira bolha vazia), is_system_message nao-booleano ("false" e
  // truthy) trocava mensagem comum por mensagem de sistema, created_at
  // sujo ordenava com NaN e fazia o formatDistanceToNow lancar excecao, e
  // read_at sujo nao-nulo exibia recibo de leitura falso.
  const validRow = {
    id: "msg-1",
    chat_id: "chat-1",
    sender_profile_id: "profile-1",
    message: "Cheguei no ponto de embarque",
    is_system_message: false,
    read_at: "2026-04-19T10:01:00Z",
    created_at: "2026-04-19T10:00:00Z",
  };

  it("puro: linha provada resolve com todos os campos do contrato", () => {
    const resolved = resolveChatMessageRow(validRow);
    expect(resolved).toEqual({
      id: "msg-1",
      chat_id: "chat-1",
      sender_profile_id: "profile-1",
      message: "Cheguei no ponto de embarque",
      is_system_message: false,
      read_at: "2026-04-19T10:01:00Z",
      created_at: "2026-04-19T10:00:00Z",
    });
  });

  it("puro: mensagem de sistema provada preserva o booleano e o read_at nulo", () => {
    const resolved = resolveChatMessageRow({
      ...validRow,
      is_system_message: true,
      read_at: null,
    });
    expect(resolved?.is_system_message).toBe(true);
    expect(resolved?.read_at).toBeNull();
  });

  it("puro: identificador ou remetente nao provado tira a linha da superficie", () => {
    expect(resolveChatMessageRow(null)).toBeNull();
    expect(resolveChatMessageRow("linha")).toBeNull();
    expect(resolveChatMessageRow([])).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, id: "" })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, id: 42 })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, chat_id: null })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, chat_id: "" })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, sender_profile_id: {} })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, sender_profile_id: "" })).toBeNull();
  });

  it("puro: texto fora do CHECK da tabela (1 a 2000 apos o trim) tira a linha", () => {
    expect(resolveChatMessageRow({ ...validRow, message: "" })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, message: "   " })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, message: 42 })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, message: null })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, message: { text: "oi" } })).toBeNull();
    expect(
      resolveChatMessageRow({ ...validRow, message: "a".repeat(2001) }),
    ).toBeNull();
    // No teto do contrato, resolve — e o texto gravado e preservado sem trim
    const atLimit = resolveChatMessageRow({
      ...validRow,
      message: ` ${"a".repeat(2000)} `,
    });
    expect(atLimit?.message).toBe(` ${"a".repeat(2000)} `);
  });

  it("puro: is_system_message so entra como booleano de verdade", () => {
    expect(resolveChatMessageRow({ ...validRow, is_system_message: "false" })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, is_system_message: 1 })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, is_system_message: null })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, is_system_message: undefined })).toBeNull();
  });

  it("puro: created_at precisa ser data analisavel (ordenacao e formatacao dependem)", () => {
    expect(resolveChatMessageRow({ ...validRow, created_at: "" })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, created_at: "nao-e-data" })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, created_at: 1713434400 })).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, created_at: null })).toBeNull();
  });

  it("puro: read_at sujo vira ausencia (null), nunca recibo coagido — a linha sobrevive", () => {
    expect(resolveChatMessageRow({ ...validRow, read_at: 123 })?.read_at).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, read_at: {} })?.read_at).toBeNull();
    expect(
      resolveChatMessageRow({ ...validRow, read_at: "nao-e-data" })?.read_at,
    ).toBeNull();
    expect(resolveChatMessageRow({ ...validRow, read_at: undefined })?.read_at).toBeNull();
    expect(
      resolveChatMessageRow({ ...validRow, read_at: "2026-04-19T10:05:00Z" })?.read_at,
    ).toBe("2026-04-19T10:05:00Z");
  });

  it("fiação: ChatService usa a barreira e confere o chat da assinatura, sem cast integral", () => {
    const service = readFileSync(
      "src/core/mobility/services/ChatService.ts", "utf8");
    expect(service).toContain("resolveChatMessageRow(row)");
    expect(service).toContain("message.chat_id !== chatId");
    expect(service).not.toContain("as unknown as ChatMessage");
  });
});

describe("identidade do motorista (bootstrap admin) fail-closed (onda39)", () => {
  // Superficie registrada na onda36: useDriverProfileIdentity adotava o
  // registro do motorista devolvido pelo bootstrap admin com cast
  // integral — result.data as unknown as DriverDataRecord. O payload e
  // jsonb sem tipo por construcao: a RPC
  // mobility_rpc_ensure_admin_driver_profile (20260910064706) devolve
  // { success, data: to_jsonb(driver_data) } e o proprio
  // MobilityRpcService declara data?: Record<string, unknown>.
  // profile_id nao-string alimentava o getStatus de disponibilidade e
  // virava driverProfileId/isRegistered; "false" em texto em
  // can_do_rides/can_do_delivery e truthy e decidia acesso no
  // DriverGuard e nos selos dos layouts; rating sujo e contadores
  // fracionarios/negativos viravam as estatisticas oficiais exibidas.
  const validRow = {
    id: "driver-data-1",
    profile_id: "profile-1",
    is_online: false,
    is_available: false,
    is_verified: false,
    subscription_active: false,
    rating: 5,
    total_rides: 0,
    total_rides_completed: 0,
    total_rides_cancelled: 0,
    acceptance_rate: 100,
    cancellation_rate: 0,
    license_number: null,
    license_category: null,
    license_expiry: null,
    license_state: null,
    vehicle_type: null,
    vehicle_plate: null,
    vehicle_model: null,
    vehicle_year: null,
    vehicle_color: null,
    documents_verified: false,
    documents_verified_at: null,
    background_check_status: "approved",
    background_check_date: "2026-04-19T10:00:00Z",
    can_do_delivery: true,
    can_do_rides: true,
    last_location_update: null,
    created_at: "2026-04-19T10:00:00Z",
    updated_at: "2026-04-19T10:00:00Z",
    current_location: null,
    vehicle: { model: "Onix" },
  };

  it("puro: registro provado resolve com todos os campos do contrato", () => {
    expect(resolveDriverDataRecord(validRow)).toEqual({
      ...validRow,
      is_suspended: null,
    });
  });

  it("puro: sem profile_id provado nao ha identidade pra adotar", () => {
    expect(resolveDriverDataRecord(null)).toBeNull();
    expect(resolveDriverDataRecord("registro")).toBeNull();
    expect(resolveDriverDataRecord([])).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, profile_id: "" })).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, profile_id: 42 })).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, profile_id: null })).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, profile_id: {} })).toBeNull();
    const { profile_id: _omit, ...semProfileId } = validRow;
    expect(resolveDriverDataRecord(semProfileId)).toBeNull();
  });

  it("puro: booleano sujo vira ausencia (null), nunca verdade coagida", () => {
    // "false" em texto e truthy: sem a barreira, ligava a capacidade
    const resolved = resolveDriverDataRecord({
      ...validRow,
      can_do_rides: "false",
      can_do_delivery: 1,
      is_verified: "true",
      documents_verified: {},
    });
    expect(resolved?.can_do_rides).toBeNull();
    expect(resolved?.can_do_delivery).toBeNull();
    expect(resolved?.is_verified).toBeNull();
    expect(resolved?.documents_verified).toBeNull();
    expect(resolved?.profile_id).toBe("profile-1");
    // booleano de verdade sobrevive nos dois sentidos
    expect(
      resolveDriverDataRecord({ ...validRow, can_do_rides: false })?.can_do_rides,
    ).toBe(false);
  });

  it("puro: numeros fora do contrato gravado viram ausencia", () => {
    // CHECKs de driver_data (20260418070000): rating 0-5, contadores
    // INTEGER >= 0, taxas 0-100
    expect(resolveDriverDataRecord({ ...validRow, rating: 99 })?.rating).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, rating: -1 })?.rating).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, rating: "4.9" })?.rating).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, rating: NaN })?.rating).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, total_rides: 2.7 })?.total_rides).toBeNull();
    expect(resolveDriverDataRecord({ ...validRow, total_rides: -3 })?.total_rides).toBeNull();
    expect(
      resolveDriverDataRecord({ ...validRow, acceptance_rate: 140 })?.acceptance_rate,
    ).toBeNull();
    expect(
      resolveDriverDataRecord({ ...validRow, vehicle_year: "2020" })?.vehicle_year,
    ).toBeNull();
    // dentro do contrato, preserva — inclusive os zeros provados
    const resolved = resolveDriverDataRecord({
      ...validRow,
      rating: 4.5,
      total_rides: 12,
      acceptance_rate: 87.5,
      vehicle_year: 2020,
    });
    expect(resolved?.rating).toBe(4.5);
    expect(resolved?.total_rides).toBe(12);
    expect(resolved?.acceptance_rate).toBe(87.5);
    expect(resolved?.vehicle_year).toBe(2020);
    expect(resolveDriverDataRecord(validRow)?.rating).toBe(5);
  });

  it("puro: textos e datas sujos viram ausencia, provados sao preservados", () => {
    const resolved = resolveDriverDataRecord({
      ...validRow,
      vehicle_plate: 42,
      background_check_status: {},
      documents_verified_at: "nao-e-data",
      license_number: "CNH-123",
      license_expiry: "2027-05-01",
    });
    expect(resolved?.vehicle_plate).toBeNull();
    expect(resolved?.background_check_status).toBeNull();
    expect(resolved?.documents_verified_at).toBeNull();
    expect(resolved?.license_number).toBe("CNH-123");
    expect(resolved?.license_expiry).toBe("2027-05-01");
  });

  it("puro: campos fora do contrato de identidade passam intactos", () => {
    // DriverDataRecord e registro aberto por desenho (index signature);
    // o que nao e campo de identidade segue como a leitura tipada devolve
    const resolved = resolveDriverDataRecord(validRow);
    expect(resolved?.id).toBe("driver-data-1");
    expect(resolved?.vehicle).toEqual({ model: "Onix" });
    expect(resolved?.current_location).toBeNull();
  });

  it("fiação: o hook prova a resposta do bootstrap ou falha honesto, sem cast integral", () => {
    const hook = readFileSync(
      "src/core/mobility/hooks/useDriverProfileIdentity.ts", "utf8");
    expect(hook).toContain("resolveDriverDataRecord(result.data)");
    expect(hook).toContain(
      "Resposta invalida ao preparar perfil operacional de motorista");
    expect(hook).not.toContain("as unknown as DriverDataRecord");
  });
});
