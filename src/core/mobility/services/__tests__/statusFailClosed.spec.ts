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
  getPaymentMethodLabel as getBusinessPaymentMethodLabel,
  isPaymentMethodSelected,
  normalizePaymentMethodSelection,
  togglePaymentMethodSelection,
} from "@/core/business/constants/paymentMethods";
import {
  hasSpecialty,
  normalizeSpecialties,
} from "@/core/business/constants/specialties";
import { resolveChatMessageRow, resolveRideChatRow } from "../chatMessage";
import {
  resolveDriverDataRecord,
  resolveDriverDataSummary,
} from "../driverDataRecord";
import { toRideRequestContract } from "../RideRequestContractMapper";
import {
  normalizeFinancialStatus,
  normalizeLogisticsStatus,
} from "../../delivery/services/OrderDeliverySSOTService";
import { normalizeGastronomyStatus } from "@/core/verticals/gastronomy/hooks/useGastronomyStatus";
// Composicao da frente corridas-2 (onda-pc-1): imports dos blocos das ondas
// 18/20/21/22/24/25/26/28/30/31/32/34/35/36/38/40/41/42 (ver cabecalho junto
// ao bloco da onda18).
import { normalizeDriverRating } from "../driverRating";
import { normalizeCoordinatePair } from "../coordinatePair";
import { normalizeRideCount } from "../driverCount";
import { resolveFareAmount, sumFareAmounts } from "../fareMoney";
import {
  normalizeAvailableDriver,
  normalizeDriverAvailability,
} from "../driverAvailability";
import {
  normalizeHandoffCandidate,
  normalizeHandoffCandidates,
} from "../failedDeliveryHandoffCandidate";
import {
  normalizeTrustDispatchPolicy,
  normalizeTrustRiskLevel,
  resolveTrustDecisionView,
} from "../trustDecision";
import {
  normalizeReportSeverity,
  normalizeReportStatus,
  normalizeReportType,
  normalizeReporterType,
  resolveRideReportRow,
} from "../rideReport";
import {
  normalizeBoardingPointLimit,
  resolveBoardingPointLocationId,
  resolvePickupLocationJoin,
  resolveRecentPickupLocationRow,
  resolveRecentPickupLocationRows,
} from "../boardingPoint";
import {
  getFacilityById,
  getFacilityIcon,
  getFacilityLabel,
  isFacilitySelected,
  normalizeFacilitySelection,
  toggleFacilitySelection,
} from "@/core/business/constants/facilities";
import {
  getServiceModeById,
  getServiceModeLabel,
  isServiceModeSelected,
  normalizeServiceModeSelection,
  toggleServiceModeSelection,
} from "@/core/business/constants/serviceModes";
import {
  getSocialPlatformById,
  getSocialPlatformLabel,
  getSocialUrl,
  validateSocialUsername,
} from "@/core/business/constants/socialPlatforms";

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


// ============================================================================
// Composicao da frente corridas-2 (onda-pc-1): blocos das ondas 18, 20, 21,
// 22, 24, 25, 26, 28, 30, 31, 32, 34, 35, 36, 38, 40, 41 e 42, compostos
// sobre o estado atual da main (fontes compostas na mesma branch quando a
// fonte tambem faltava). Divergencias registradas: onda22 (tarifa — SSOT
// fareMoney da main vence o resolveCompletedRideFare da lane; ver o bloco)
// e onda20 (preco — a fiacao composta mantem o parseFareMoney da main; so
// as coordenadas foram compostas da lane).
// ============================================================================
describe("rating do motorista fail-closed (onda18)", () => {
  it("só finito em [0,5] é rating; resto vira 0 (sem avaliações)", () => {
    // Escrita já impõe 0–5 (mobilitySchemas), mas a leitura confiava na
    // linha/view: `rating ?? 0` deixava 99/negativo/NaN passarem como
    // reputação real. Inválido NÃO é clampado para 5 — isso inventaria
    // reputação máxima; vira 0, a convenção de "sem avaliações".
    expect(normalizeDriverRating(4.7)).toBe(4.7);
    expect(normalizeDriverRating(0)).toBe(0);
    expect(normalizeDriverRating(5)).toBe(5);
    expect(normalizeDriverRating(99)).toBe(0);
    expect(normalizeDriverRating(-1)).toBe(0);
    expect(normalizeDriverRating(Number.NaN)).toBe(0);
    expect(normalizeDriverRating(Infinity)).toBe(0);
    expect(normalizeDriverRating(null)).toBe(0);
    expect(normalizeDriverRating(undefined)).toBe(0);
    // numeric do PostgREST pode chegar como string.
    expect(normalizeDriverRating("4.5")).toBe(4.5);
    expect(normalizeDriverRating("99")).toBe(0);
    expect(normalizeDriverRating("abc")).toBe(0);
    expect(normalizeDriverRating("")).toBe(0);
  });
  it("fiação: leituras do motorista normalizam na fronteira", () => {
    const driver = readFileSync(
      "src/core/mobility/services/DriverService.ts", "utf8");
    expect(driver).toContain("normalizeDriverRating(driverData.rating)");
    expect(driver).toContain("normalizeDriverRating(data.rating)");
    expect(driver).not.toContain("rating ?? 0");
    const queries = readFileSync(
      "src/core/mobility/services/MobilityServiceDriverQueries.ts", "utf8");
    expect(queries).toContain("normalizeDriverRating(row.rating)");
    expect(queries).toContain("normalizeDriverRating(row.avg_rating)");
    expect(queries).toContain("normalizeDriverRating(data.avg_rating)");
    expect(queries).not.toContain("avg_rating ?? 0");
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
    // Onda46: o julgamento saiu do servico pro juiz unico rideRating.ts
    // (identidade ecoada + contagem sem coercao); a fiacao provada e a
    // barreira, e a media segue normalizada la dentro.
    expect(rating).toContain("resolveRideRatingSummary(data, profileId)");
    expect(rating).not.toContain("Number(summary.total_ratings)");
    const judge = readFileSync("src/core/mobility/services/rideRating.ts", "utf8");
    expect(judge).toContain("normalizeDriverRating(value.average_rating)");
    const tracking = readFileSync("src/core/mobility/services/RideTrackingAccessService.ts", "utf8");
    expect(tracking).toContain("Math.abs(raw.latitude) > 90");
    expect(tracking).toContain("Math.abs(raw.longitude) > 180");
  });
});


describe("coordenadas do dispatch fail-closed (onda20)", () => {
  it("puro normalizeCoordinatePair: par valido passa, resto vira par nulo", () => {
    expect(normalizeCoordinatePair(-12.97, -38.5)).toEqual({ lat: -12.97, lng: -38.5 });
    expect(normalizeCoordinatePair(0, 0)).toEqual({ lat: 0, lng: 0 });
    expect(normalizeCoordinatePair(90, 180)).toEqual({ lat: 90, lng: 180 });
    expect(normalizeCoordinatePair(999, -38.5)).toEqual({ lat: null, lng: null });
    expect(normalizeCoordinatePair(-12.97, 181)).toEqual({ lat: null, lng: null });
    expect(normalizeCoordinatePair(Number.NaN, -38.5)).toEqual({ lat: null, lng: null });
    expect(normalizeCoordinatePair(-12.97, null)).toEqual({ lat: null, lng: null });
    expect(normalizeCoordinatePair(undefined, undefined)).toEqual({ lat: null, lng: null });
  });
  it("fiação: ofertas do dispatch e handoff usam a barreira, nunca a linha crua", () => {
    const offer = readFileSync("src/core/mobility/services/MobilityOfferService.ts", "utf8");
    expect(offer).toContain("normalizeCoordinatePair(");
    expect(offer).not.toContain("originLat: ride.origin_lat");
    expect(offer).not.toContain("destinationLat: ride.destination_lat");
    const handoff = readFileSync("src/core/mobility/services/FailedDeliveryHandoffService.ts", "utf8");
    expect(handoff).toContain("normalizeCoordinatePair(offer.origin_lat, offer.origin_lng)");
    expect(handoff).not.toContain("finiteNumber(offer.origin_lat)");
    const mapper = readFileSync("src/core/mobility/services/RideRequestContractMapper.ts", "utf8");
    expect(mapper).toContain('from "./coordinatePair"');
  });
});

describe("currentLocation do motorista fail-closed (onda21)", () => {
  it("puro: localização atual suja do motorista nunca é localização real", () => {
    // Linha de driver_availability com lat fora do globo / meia-pareja / NaN
    expect(normalizeCoordinatePair(999, -38.5)).toEqual({ lat: null, lng: null });
    expect(normalizeCoordinatePair(-12.97, null)).toEqual({ lat: null, lng: null });
    expect(normalizeCoordinatePair(Number.NaN, Number.NaN)).toEqual({ lat: null, lng: null });
    // Localização real do motorista (e o 0,0 legítimo) seguem passando
    expect(normalizeCoordinatePair(-12.97, -38.5)).toEqual({ lat: -12.97, lng: -38.5 });
    expect(normalizeCoordinatePair(0, 0)).toEqual({ lat: 0, lng: 0 });
  });
  it("fiação: DriverAvailabilityService passa currentLocation pela barreira em toda a cadeia", () => {
    const svc = readFileSync("src/core/mobility/services/DriverAvailabilityService.ts", "utf8");
    // getStatus: a linha crua não vira mais currentLocation direto — desde
    // a onda24 a normalização mora no puro driverAvailability.ts e o
    // serviço delega pra ele (antes era inline neste arquivo).
    const availabilityPure = readFileSync(
      "src/core/mobility/services/driverAvailability.ts", "utf8");
    // Fiacao vigente (mais estrita): normaliza, exige o perfil pedido e
    // linha fora do contrato lanca — nunca volta como presenca inventada.
    expect(svc).toContain("const status = normalizeDriverAvailability(data);");
    expect(svc).toContain("status.profileId !== driverProfileId");
    // Guard defasado no tip (onda46): a fiacao vigente e mais estrita —
    // so numero de verdade entra na barreira, o resto vira undefined.
    expect(availabilityPure).toContain(
      'typeof row.current_lat === "number" ? row.current_lat : undefined');
    expect(availabilityPure).toContain(
      'typeof row.current_lng === "number" ? row.current_lng : undefined');
    expect(svc).not.toContain("data.current_lat != null && data.current_lng != null");
    expect(svc).not.toContain("? { lat: data.current_lat, lng: data.current_lng }");
    // findAvailableDriversForRide: motorista sem par válido (ou distância
    // inválida) é pulado, nunca entra com Number() cru / 0,0 inventado
    expect(availabilityPure).toContain(
      "row.current_lat == null ? Number.NaN : Number(row.current_lat)");
    expect(svc).not.toContain("lat: Number(driver.current_lat),");
    expect(svc).not.toContain("lng: Number(driver.current_lng),");
    // setAvailable: a mesma barreira valida a entrada, sem faixa inline duplicada
    expect(svc).toContain("normalizeCoordinatePair(location.lat, location.lng)");
    expect(svc).not.toContain("location.lat < -90");
    expect(svc).not.toContain("location.lng > 180");
    // Consumidor do quadro aberto segue lendo só o status já saneado
    const offer = readFileSync("src/core/mobility/services/MobilityOfferService.ts", "utf8");
    expect(offer).toContain("DriverAvailabilityService.getStatus(driverProfileId)");
    expect(offer).toContain("const { lat, lng } = driverStatus.currentLocation;");
  });
});

describe("ganhos/contagem do DriverService fail-closed (onda22)", () => {
  // DIVERGENCIA REGISTRADA (composicao da frente corridas-2, onda-pc-1):
  // a lane resolvia a tarifa por resolveCompletedRideFare (ridePrice.ts,
  // actual_fare primeiro, validacao frouxa de sinal/finitude). A main
  // adotou o SSOT fareMoney.ts (onda11): resolveFareAmount(final, actual)
  // — final_price primeiro, validacao estrita de dinheiro BRL (finito,
  // >= 0, no maximo 2 casas) — decisao documentada no cabecalho do
  // proprio modulo ("nessa ordem, em todo lugar"). A main vence: este
  // bloco prova o contrato vigente; a parte de contagem (normalizeRideCount)
  // e a fiacao do DriverService sao as da lane, sem divergencia.
  it("puro resolveFareAmount/sumFareAmounts (SSOT fareMoney): final primeiro, tarifa suja nunca subtrai nem envenena a soma", () => {
    expect(resolveFareAmount(30, null)).toBe(30);
    expect(resolveFareAmount(null, 30)).toBe(30);
    expect(resolveFareAmount(25.5, 20)).toBe(25.5);
    // final invalido cai pro actual valido; sem nenhum valido, contribui 0
    expect(resolveFareAmount(-1, 20)).toBe(20);
    expect(resolveFareAmount(-50, -1)).toBe(0);
    expect(resolveFareAmount(Number.NaN, Number.NaN)).toBe(0);
    expect(resolveFareAmount(undefined, undefined)).toBe(0);
    // estrito BRL: 3 casas decimais nao e dinheiro valido
    expect(resolveFareAmount(10.999, null)).toBe(0);
    const total = sumFareAmounts([
      { actual_fare: 30 },
      { actual_fare: -50, final_price: null },
      { actual_fare: Number.NaN, final_price: 10 },
    ]);
    expect(total).toBe(40);
  });
  it("puro normalizeRideCount: só inteiro finito >= 0 é contagem", () => {
    expect(normalizeRideCount(42)).toBe(42);
    expect(normalizeRideCount(0)).toBe(0);
    expect(normalizeRideCount("17")).toBe(17);
    expect(normalizeRideCount(-3)).toBe(0);
    expect(normalizeRideCount(2.5)).toBe(0);
    expect(normalizeRideCount(Number.NaN)).toBe(0);
    expect(normalizeRideCount(null)).toBe(0);
    expect(normalizeRideCount(undefined)).toBe(0);
  });
  it("fiação: DriverService não soma nem expõe a linha crua", () => {
    const svc = readFileSync("src/core/mobility/services/DriverService.ts", "utf8");
    expect(svc).toContain("sumFareAmounts(payments)");
    expect(svc).toContain("resolveFareAmount(row.final_price, row.actual_fare)");
    expect(svc).not.toContain("payment.actual_fare ?? payment.final_price ?? 0");
    expect(svc).not.toContain("row.actual_fare ?? row.final_price ?? 0");
    expect(svc).toContain("normalizeRideCount(driverData.total_rides)");
    expect(svc).toContain("normalizeRideCount(data.total_rides)");
    expect(svc).not.toContain("total_rides ?? 0");
    // Semana de ganhos: data inválida é pulada, não derruba com RangeError
    expect(svc).toContain("Number.isNaN(createdAt.getTime())");
    expect(svc).not.toContain("new Date(row.created_at).toISOString()");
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


describe("presença do motorista fail-closed (onda24)", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    profile_id: "d1",
    is_online: true,
    is_available: true,
    current_lat: -12.97,
    current_lng: -38.5,
    last_location_update: "2026-06-15T10:00:00Z",
    last_seen_at: "2026-06-15T10:00:00Z",
    active_ride_id: null,
    busy_since: null,
    active_ride_mode: null,
    updated_at: "2026-06-15T10:00:00Z",
    ...over,
  });
  it("puro: só boolean literal prova online/disponível; string truthy não prova", () => {
    const dirty = normalizeDriverAvailability(
      row({ is_online: "true", is_available: "true" }),
    );
    expect(dirty?.isOnline).toBe(false);
    expect(dirty?.isAvailable).toBe(false);
    expect(dirty?.status).toBe("offline");
    const ok = normalizeDriverAvailability(row());
    expect(ok?.isOnline).toBe(true);
    expect(ok?.isAvailable).toBe(true);
    expect(ok?.status).toBe("online_available");
    expect(ok?.currentLocation).toEqual({ lat: -12.97, lng: -38.5 });
  });
  it("puro: corrida ativa vence disponibilidade (busy, nunca available)", () => {
    const busy = normalizeDriverAvailability(
      row({ active_ride_id: "r9", active_ride_mode: "ride" }),
    );
    expect(busy?.status).toBe("busy");
    expect(busy?.isAvailable).toBe(false);
    expect(busy?.activeRideId).toBe("r9");
    expect(busy?.activeRideMode).toBe("ride");
  });
  it("puro: modo/datas fora do contrato somem; perfil/atualização inválidos recusam a linha", () => {
    const dirty = normalizeDriverAvailability(
      row({
        active_ride_id: "r9",
        active_ride_mode: "helicoptero",
        last_seen_at: "lixo",
        busy_since: "",
      }),
    );
    expect(dirty?.activeRideMode).toBeUndefined();
    expect(dirty?.lastSeenAt).toBeUndefined();
    expect(dirty?.busySince).toBeUndefined();
    expect(normalizeDriverAvailability(row({ updated_at: "lixo" }))).toBeNull();
    expect(normalizeDriverAvailability(row({ profile_id: "  " }))).toBeNull();
    expect(normalizeDriverAvailability(null)).toBeNull();
  });
  it("puro normalizeAvailableDriver: candidato do dispatch sem invenção", () => {
    const base = {
      profile_id: "d1",
      distance_km: "3.25",
      rating: "4.5",
      current_lat: -12.97,
      current_lng: -38.5,
      last_seen_at: "2026-06-15T10:00:00Z",
    };
    expect(normalizeAvailableDriver(base)).toEqual({
      profileId: "d1",
      distance: 3.25,
      rating: 4.5,
      currentLocation: { lat: -12.97, lng: -38.5 },
      lastSeenAt: "2026-06-15T10:00:00Z",
    });
    // rating sujo vira 0 (sem reputação provada), nunca 99/NaN crus
    expect(normalizeAvailableDriver({ ...base, rating: 99 })?.rating).toBe(0);
    expect(normalizeAvailableDriver({ ...base, rating: Number.NaN })?.rating).toBe(0);
    // distância/coordenada/last-seen/perfil inválidos: candidato não existe
    expect(normalizeAvailableDriver({ ...base, distance_km: -1 })).toBeNull();
    expect(normalizeAvailableDriver({ ...base, distance_km: null })).toBeNull();
    expect(normalizeAvailableDriver({ ...base, current_lat: null })).toBeNull();
    expect(normalizeAvailableDriver({ ...base, current_lat: 999 })).toBeNull();
    expect(normalizeAvailableDriver({ ...base, last_seen_at: "lixo" })).toBeNull();
    expect(normalizeAvailableDriver({ ...base, profile_id: "" })).toBeNull();
  });
  it("fiação: DriverAvailabilityService usa as barreiras, sem cast nem Number cru", () => {
    const svc = readFileSync(
      "src/core/mobility/services/DriverAvailabilityService.ts", "utf8");
    // Fiacao vigente (mais estrita): normaliza, exige o perfil pedido e
    // linha fora do contrato lanca — nunca volta como presenca inventada.
    expect(svc).toContain("const status = normalizeDriverAvailability(data);");
    expect(svc).toContain("status.profileId !== driverProfileId");
    expect(svc).toContain("normalizeAvailableDriver(driver)");
    expect(svc).not.toContain("as 'ride' | 'motoboy' | null");
    expect(svc).not.toContain("rating: Number(driver.rating ?? 0)");
    expect(svc).not.toContain("isOnline: data.is_online");
    const pure = readFileSync(
      "src/core/mobility/services/driverAvailability.ts", "utf8");
    expect(pure).toContain('row.is_online === true');
    expect(pure).toContain("normalizeDriverRating(row.rating)");
    expect(pure).toContain("normalizeCoordinatePair(");
  });
});

describe("candidatos do handoff de entrega falhada fail-closed (onda25)", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    profile_id: "d1",
    distance_km: 0.4,
    rating: 4.8,
    risk_level: "trusted",
    dispatch_policy: "normal",
    ...over,
  });
  it("puro: linha íntegra vira candidato tipado pelos contratos de trust", () => {
    expect(normalizeHandoffCandidate(row())).toEqual({
      profileId: "d1",
      distanceKm: 0.4,
      rating: 4.8,
      riskLevel: "trusted",
      dispatchPolicy: "normal",
    });
    expect(
      normalizeHandoffCandidate(
        row({ risk_level: "critical", dispatch_policy: "block_until_admin_review" }),
      ),
    ).toMatchObject({
      riskLevel: "critical",
      dispatchPolicy: "block_until_admin_review",
    });
    // distância textual numérica e distância 0 são reais
    expect(normalizeHandoffCandidate(row({ distance_km: "0.25" }))?.distanceKm).toBe(0.25);
    expect(normalizeHandoffCandidate(row({ distance_km: 0 }))?.distanceKm).toBe(0);
  });
  it("puro: sem perfil provado ou sem distância válida o candidato não existe", () => {
    expect(normalizeHandoffCandidate(row({ profile_id: "" }))).toBeNull();
    expect(normalizeHandoffCandidate(row({ profile_id: "   " }))).toBeNull();
    expect(normalizeHandoffCandidate(row({ profile_id: null }))).toBeNull();
    expect(normalizeHandoffCandidate(row({ distance_km: -0.1 }))).toBeNull();
    expect(normalizeHandoffCandidate(row({ distance_km: Number.NaN }))).toBeNull();
    expect(normalizeHandoffCandidate(row({ distance_km: null }))).toBeNull();
    expect(normalizeHandoffCandidate(row({ distance_km: "perto" }))).toBeNull();
    expect(normalizeHandoffCandidate(null)).toBeNull();
    expect(normalizeHandoffCandidate(undefined)).toBeNull();
  });
  it("puro: rating sujo vira ausência (null), nunca 99/NaN nem 0 inventado", () => {
    expect(normalizeHandoffCandidate(row({ rating: null }))?.rating).toBeNull();
    expect(normalizeHandoffCandidate(row({ rating: 99 }))?.rating).toBeNull();
    expect(normalizeHandoffCandidate(row({ rating: -1 }))?.rating).toBeNull();
    expect(normalizeHandoffCandidate(row({ rating: Number.NaN }))?.rating).toBeNull();
    expect(normalizeHandoffCandidate(row({ rating: "3.5" }))?.rating).toBe(3.5);
    expect(normalizeHandoffCandidate(row({ rating: 0 }))?.rating).toBe(0);
  });
  it("puro: risk/policy fora do contrato viram null, candidato segue existindo", () => {
    const dirty = normalizeHandoffCandidate(
      row({ risk_level: "inventado", dispatch_policy: "qualquer" }),
    );
    expect(dirty).not.toBeNull();
    expect(dirty?.riskLevel).toBeNull();
    expect(dirty?.dispatchPolicy).toBeNull();
    const absent = normalizeHandoffCandidate(
      row({ risk_level: null, dispatch_policy: null }),
    );
    expect(absent?.riskLevel).toBeNull();
    expect(absent?.dispatchPolicy).toBeNull();
  });
  it("puro lista: descarta linhas sujas e nunca repete o mesmo motorista", () => {
    const list = normalizeHandoffCandidates([
      row(),
      row({ distance_km: 0.1 }), // mesmo perfil: fica a 1ª ocorrência (mais próxima)
      row({ profile_id: "d2", distance_km: -3 }), // suja: fora
      row({ profile_id: "d3", distance_km: 0.5, rating: 99 }),
    ]);
    expect(list.map((c) => c.profileId)).toEqual(["d1", "d3"]);
    expect(list[0].distanceKm).toBe(0.4);
    expect(list[1].rating).toBeNull();
    expect(normalizeHandoffCandidates(null)).toEqual([]);
    expect(normalizeHandoffCandidates(undefined)).toEqual([]);
  });
  it("fiação: AdminService delega à barreira, sem mapear a linha crua", () => {
    const svc = readFileSync(
      "src/core/mobility/services/FailedDeliveryHandoffAdminService.ts", "utf8");
    expect(svc).toContain("return normalizeHandoffCandidates(data.drivers);");
    expect(svc).not.toContain("distanceKm: driver.distance_km");
    expect(svc).not.toContain("riskLevel: driver.risk_level");
    expect(svc).not.toContain("dispatchPolicy: driver.dispatch_policy");
    expect(svc).not.toContain("rating: driver.rating");
    const pure = readFileSync(
      "src/core/mobility/services/failedDeliveryHandoffCandidate.ts", "utf8");
    expect(pure).toContain("Number.isFinite(distance)");
    // Desde a onda26 as unioes vivem no contrato compartilhado
    // trustDecision.ts; o puro do handoff delega a ele.
    expect(pure).toContain("normalizeTrustRiskLevel(row.risk_level)");
    expect(pure).toContain("normalizeTrustDispatchPolicy(row.dispatch_policy)");
    const trust = readFileSync(
      "src/core/mobility/services/trustDecision.ts", "utf8");
    expect(trust).toContain('"critical"');
    expect(trust).toContain('"block_until_admin_review"');
  });
});

describe("decisao de trust da oferta fail-closed (onda26)", () => {
  it("puro: par integro vira decisao tipada, em todos os niveis do contrato", () => {
    expect(resolveTrustDecisionView("trusted", "normal")).toEqual({
      risk_level: "trusted",
      dispatch_policy: "normal",
    });
    expect(resolveTrustDecisionView("critical", "block_until_admin_review"))
      .toEqual({
        risk_level: "critical",
        dispatch_policy: "block_until_admin_review",
      });
    for (const risk of ["trusted", "watchlist", "restricted", "critical"]) {
      expect(normalizeTrustRiskLevel(risk)).toBe(risk);
    }
    for (const policy of [
      "normal",
      "limited_priority",
      "review_before_assignment",
      "block_until_admin_review",
    ]) {
      expect(normalizeTrustDispatchPolicy(policy)).toBe(policy);
    }
  });
  it("puro: risk fora do contrato nao vira decisao, mesmo com policy valida", () => {
    expect(resolveTrustDecisionView("CRITICAL", "normal")).toBeNull();
    expect(resolveTrustDecisionView("inventado", "normal")).toBeNull();
    expect(resolveTrustDecisionView(" trusted", "normal")).toBeNull();
    expect(resolveTrustDecisionView("", "normal")).toBeNull();
    expect(resolveTrustDecisionView(42, "normal")).toBeNull();
    expect(resolveTrustDecisionView(true, "normal")).toBeNull();
    expect(normalizeTrustRiskLevel("watchlist ")).toBeNull();
    expect(normalizeTrustRiskLevel(null)).toBeNull();
    expect(normalizeTrustRiskLevel(undefined)).toBeNull();
  });
  it("puro: policy fora do contrato nao vira decisao, mesmo com risk valido", () => {
    expect(resolveTrustDecisionView("restricted", "BLOCK")).toBeNull();
    expect(resolveTrustDecisionView("restricted", "qualquer")).toBeNull();
    expect(resolveTrustDecisionView("restricted", "")).toBeNull();
    expect(normalizeTrustDispatchPolicy("normal ")).toBeNull();
    expect(normalizeTrustDispatchPolicy(0)).toBeNull();
    expect(normalizeTrustDispatchPolicy(null)).toBeNull();
  });
  it("puro: ausencia de qualquer lado = sem decisao (estado neutro)", () => {
    expect(resolveTrustDecisionView(null, "normal")).toBeNull();
    expect(resolveTrustDecisionView("trusted", null)).toBeNull();
    expect(resolveTrustDecisionView(null, null)).toBeNull();
    expect(resolveTrustDecisionView(undefined, undefined)).toBeNull();
  });
  it("fiacao: OfferService delega ao contrato, sem cast cru da linha", () => {
    const svc = readFileSync(
      "src/core/mobility/services/MobilityOfferService.ts", "utf8");
    expect(svc).toContain(
      "return resolveTrustDecisionView(ride.risk_level, ride.dispatch_policy);",
    );
    expect(svc).not.toContain("as TrustRiskLevel");
    expect(svc).not.toContain("as TrustDispatchPolicy");
    const trust = readFileSync(
      "src/core/mobility/services/trustDecision.ts", "utf8");
    expect(trust).toContain("TRUST_RISK_LEVELS.includes(");
    expect(trust).toContain("TRUST_DISPATCH_POLICIES.includes(");
    expect(trust).toContain("if (!risk || !policy) return null;");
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


describe("exibicao nas listas de corridas fail-closed (onda28)", () => {
  it("auditoria: CanonicalDriverRidesList nao exibe nada por conta propria", () => {
    const canonical = readFileSync(
      "src/core/mobility/components/driver/CanonicalDriverRidesList.tsx",
      "utf8");
    // A lista canonica so delega a apresentacao ao DriverRidesList (onda27)
    expect(canonical).toContain("<DriverRidesList");
    expect(canonical).not.toContain("RIDE_STATUS_LABELS");
    expect(canonical).not.toContain("TRUST_RISK_LABELS");
    expect(canonical).not.toContain("trust_risk_level");
  });
  it("fiação: StatusBadge nunca exibe o status cru como rotulo", () => {
    const badge = readFileSync(
      "src/core/mobility/components/StatusBadge.tsx", "utf8");
    // G101 preservado: a prop segue string crua da fronteira de leitura,
    // sem coercao para um status real ("pending" ou outro)
    expect(badge).toContain("status: string");
    expect(badge).not.toContain('return "pending"');
    // Desconhecido/sujo = rotulo neutro, nunca a string crua como selo
    expect(badge).toContain('?? "Status desconhecido"');
    expect(badge).not.toContain("?? status");
  });
  it("fiação: selo de pagamento da lista so exibe metodo provado", () => {
    const list = readFileSync(
      "src/core/mobility/components/driver/DriverRidesList.tsx", "utf8");
    expect(list).toContain(
      "function resolvePaymentBadgeLabel(paymentMethod: string): string | null {");
    // A string crua nao e fallback do selo
    expect(list).not.toContain("return paymentMethod;");
    // Contrato completo rotulado: credito/debito nao caem mais crus
    expect(list).toContain('return "Crédito";');
    expect(list).toContain('return "Débito";');
    // Sem rotulo provado, o selo nao renderiza
    expect(list).toContain("const paymentBadgeLabel = ride.payment_method");
    expect(list).toContain("{paymentBadgeLabel && (");
  });
  it("apresentação preservada: rotulos PT dos metodos provados seguem iguais", () => {
    const list = readFileSync(
      "src/core/mobility/components/driver/DriverRidesList.tsx", "utf8");
    expect(list).toContain('return "Pix";');
    expect(list).toContain('return "Dinheiro";');
    expect(list).toContain('return "Cartao na entrega";');
    expect(list).toContain('return "Link de pagamento";');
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


describe("rotulo de pagamento da empresa canonizado (onda30)", () => {
  // Dominio diferente do SSOT do passageiro (onda29): formas_pagamento e
  // lista ABERTA declarada pela empresa — o seletor grava ids do catalogo,
  // o criar/editar grava rotulos do catalogo e o seletor aceita metodo
  // personalizado em texto livre. Desconhecido NAO e dado sujo aqui:
  // canoniza o que e provadamente do catalogo e preserva o declarado.
  it("puro: ids do catalogo viram o rotulo canonico provado", () => {
    expect(getBusinessPaymentMethodLabel("pix")).toBe("PIX");
    expect(getBusinessPaymentMethodLabel("credito")).toBe("Cartão de Crédito");
    expect(getBusinessPaymentMethodLabel("debito")).toBe("Cartão de Débito");
    expect(getBusinessPaymentMethodLabel("dinheiro")).toBe("Dinheiro");
    expect(getBusinessPaymentMethodLabel("vale-refeicao")).toBe("Vale Refeição");
    expect(getBusinessPaymentMethodLabel("vale-alimentacao")).toBe("Vale Alimentação");
  });
  it("puro: normalizacao de caixa/espacos antes de julgar o id", () => {
    expect(getBusinessPaymentMethodLabel(" PIX ")).toBe("PIX");
    expect(getBusinessPaymentMethodLabel("Credito")).toBe("Cartão de Crédito");
    expect(getBusinessPaymentMethodLabel("VALE-REFEICAO")).toBe("Vale Refeição");
  });
  it("puro: rotulo gravado (criar/editar) canoniza, nao passa cru", () => {
    expect(getBusinessPaymentMethodLabel("Cartão de Crédito")).toBe("Cartão de Crédito");
    expect(getBusinessPaymentMethodLabel("cartão de crédito")).toBe("Cartão de Crédito");
    expect(getBusinessPaymentMethodLabel("vale refeição")).toBe("Vale Refeição");
    expect(getBusinessPaymentMethodLabel("Dinheiro")).toBe("Dinheiro");
  });
  it("puro: metodo personalizado declarado pela empresa e preservado (trim)", () => {
    expect(getBusinessPaymentMethodLabel("Fiado")).toBe("Fiado");
    expect(getBusinessPaymentMethodLabel("  Boleto  ")).toBe("Boleto");
  });
  it("puro: vazio/em branco vira ausencia (string vazia), nunca espaco cru", () => {
    expect(getBusinessPaymentMethodLabel("")).toBe("");
    expect(getBusinessPaymentMethodLabel("   ")).toBe("");
  });
  it("fiação: SSOT de empresas canoniza sem o fallback cru '|| id'", () => {
    const ssot = readFileSync(
      "src/core/business/constants/paymentMethods.ts", "utf8");
    expect(ssot).not.toContain("|| id");
    expect(ssot).toContain("toLowerCase()");
    expect(ssot).toContain("m.label.toLowerCase() === normalized");
  });
  it("fiação: PaymentCard nao renderiza o metodo cru em nenhum caminho", () => {
    const card = readFileSync(
      "src/modules/business/company/components/info/PaymentCard.tsx", "utf8");
    expect(card).not.toMatch(/>\s*\{method\}\s*</);
    expect(card).toContain("getPaymentMethodLabel(method)");
    expect(card).toContain("entry.label");
  });
  it("fiação: EmpresaHeroSection so destaca rotulo provado/declarado", () => {
    const hero = readFileSync(
      "src/modules/business/company/sections/EmpresaHeroSection.tsx", "utf8");
    expect(hero).toContain("getPaymentMethodLabel(item.trim())");
    expect(hero).toContain("if (!normalized) return;");
  });
});

describe("SSOTs de exibicao de empresas canonizados (onda31)", () => {
  // Mesma familia da onda30, nos demais SSOTs de exibicao de empresas de
  // core/business/constants: facilidades, modos de atendimento e redes
  // sociais resolviam por busca exata com fallback cru (`|| id`).
  // Facilidades sao lista ABERTA (seletor grava ids; criar/editar grava
  // texto livre separado por virgula) — mesmo contrato da onda30:
  // canoniza o provado (id ou rotulo, sem caixa/espacos), preserva o
  // declarado, vazio vira ausencia. Modos e plataformas sao catalogos
  // fechados, mas a chave gravada pode vir como rotulo/variante de legado
  // ou metadata — a canonizacao e a mesma, e o desconhecido segue sendo
  // texto declarado pela empresa, nunca slug cru de catalogo.
  it("facilidades: ids do catalogo viram o rotulo canonico provado", () => {
    expect(getFacilityLabel("wifi")).toBe("Wi-Fi Grátis");
    expect(getFacilityLabel("estacionamento")).toBe("Estacionamento");
    expect(getFacilityLabel("pet_friendly")).toBe("Pet Friendly");
    expect(getFacilityLabel("ar_condicionado")).toBe("Ar Condicionado");
  });
  it("facilidades: normalizacao de caixa/espacos antes de julgar o id", () => {
    expect(getFacilityLabel(" WIFI ")).toBe("Wi-Fi Grátis");
    expect(getFacilityLabel("Pet_Friendly")).toBe("Pet Friendly");
    expect(getFacilityLabel("ACESSIBILIDADE")).toBe("Acessibilidade");
  });
  it("facilidades: rotulo gravado (criar/editar) canoniza, nao passa cru", () => {
    expect(getFacilityLabel("Wi-Fi Grátis")).toBe("Wi-Fi Grátis");
    expect(getFacilityLabel("wi-fi grátis")).toBe("Wi-Fi Grátis");
    expect(getFacilityLabel("espaço kids")).toBe("Espaço Kids");
    expect(getFacilityLabel("Música ao Vivo")).toBe("Música ao Vivo");
  });
  it("facilidades: ById resolve id ou rotulo normalizado (icone acompanha)", () => {
    expect(getFacilityById(" WIFI ")?.id).toBe("wifi");
    expect(getFacilityById("wi-fi grátis")?.id).toBe("wifi");
    expect(getFacilityIcon("espaço kids")).toBe(getFacilityById("kids")?.icon);
    expect(getFacilityById("piscina")).toBeUndefined();
  });
  it("facilidades: texto declarado fora do catalogo e preservado (trim)", () => {
    expect(getFacilityLabel("Piscina")).toBe("Piscina");
    expect(getFacilityLabel("  Brinquedoteca  ")).toBe("Brinquedoteca");
  });
  it("facilidades: vazio/em branco vira ausencia (string vazia)", () => {
    expect(getFacilityLabel("")).toBe("");
    expect(getFacilityLabel("   ")).toBe("");
  });
  it("modos: ids e rotulos canonizam, declarado preservado, vazio ausente", () => {
    expect(getServiceModeLabel("delivery")).toBe("Delivery");
    expect(getServiceModeLabel(" DELIVERY ")).toBe("Delivery");
    expect(getServiceModeLabel("atendimento presencial")).toBe("Atendimento Presencial");
    expect(getServiceModeLabel("Consumo no Local")).toBe("Consumo no Local");
    expect(getServiceModeById("Retirada")?.id).toBe("retirada");
    expect(getServiceModeLabel("  Balcão  ")).toBe("Balcão");
    expect(getServiceModeLabel("")).toBe("");
    expect(getServiceModeLabel("   ")).toBe("");
  });
  it("social: plataforma canoniza por id ou rotulo normalizado", () => {
    expect(getSocialPlatformLabel("instagram")).toBe("Instagram");
    expect(getSocialPlatformLabel(" INSTAGRAM ")).toBe("Instagram");
    expect(getSocialPlatformLabel("twitter / x")).toBe("Twitter / X");
    expect(getSocialPlatformById("YouTube")?.id).toBe("youtube");
    expect(getSocialPlatformLabel("  Kwai  ")).toBe("Kwai");
    expect(getSocialPlatformLabel("")).toBe("");
  });
  it("social: URL e validacao herdam a canonizacao do ById", () => {
    expect(getSocialUrl("Instagram", "loja.exemplo")).toBe("https://instagram.com/loja.exemplo");
    expect(getSocialUrl("twitter / x", "loja")).toBe("https://twitter.com/loja");
    expect(validateSocialUsername("INSTAGRAM", "loja.exemplo")).toBe(true);
    expect(validateSocialUsername("plataforma-inexistente", "loja")).toBe(false);
    expect(getSocialUrl("plataforma-inexistente", "loja")).toBeNull();
  });
  it("fiação: nenhum dos 3 SSOTs mantem o fallback cru '|| id'", () => {
    for (const file of [
      "src/core/business/constants/facilities.ts",
      "src/core/business/constants/serviceModes.ts",
      "src/core/business/constants/socialPlatforms.ts",
    ]) {
      const ssot = readFileSync(file, "utf8");
      expect(ssot).not.toContain("|| id");
      expect(ssot).toContain("toLowerCase()");
    }
  });
  it("fiação: FacilitiesCard nao renderiza linha de facilidade vazia", () => {
    const card = readFileSync(
      "src/modules/business/company/components/info/FacilitiesCard.tsx", "utf8");
    expect(card).toContain("resolvedFacilities");
    expect(card).not.toContain("facility.replace(/_/g");
  });
});

describe("selecao dos seletores de empresas normalizada (onda32)", () => {
  // Candidato registrado na onda31: FacilitiesSelector/ServiceModesSelector
  // comparavam `selected.includes(id)` EXATO. Facilidade/modo gravado como
  // rotulo (criar/editar grava texto livre; modos vem de metadata) ou
  // variante de caixa/espacos nao aparecia marcado no editor, e o toggle
  // ADICIONAVA o id ao lado do rotulo — a mesma facilidade gravada duas
  // vezes (e o resumo contava 2). Correcao: selecao normalizada no SSOT —
  // canoniza o provado (id ou rotulo) pro id, preserva o texto declarado
  // (lista aberta, contrato onda30/31), deduplica e some com o vazio; o
  // toggle opera sobre a selecao ja normalizada, entao marcar/desmarcar
  // nunca duplica nem deixa a variante orfa.
  it("facilidades: selecao gravada como rotulo/variante canoniza pro id", () => {
    expect(normalizeFacilitySelection(["Wi-Fi Grátis"])).toEqual(["wifi"]);
    expect(normalizeFacilitySelection([" WIFI ", "Pet_Friendly"])).toEqual(["wifi", "pet_friendly"]);
    expect(normalizeFacilitySelection(["espaço kids"])).toEqual(["kids"]);
  });
  it("facilidades: id + rotulo da mesma facilidade deduplicam num id so", () => {
    expect(normalizeFacilitySelection(["wifi", "Wi-Fi Grátis", " WIFI "])).toEqual(["wifi"]);
    expect(normalizeFacilitySelection(["kids", "espaço kids"])).toEqual(["kids"]);
  });
  it("facilidades: texto declarado fora do catalogo e preservado, sem duplicar", () => {
    expect(normalizeFacilitySelection(["Piscina", " piscina "])).toEqual(["Piscina"]);
    expect(normalizeFacilitySelection(["  Brinquedoteca  "])).toEqual(["Brinquedoteca"]);
  });
  it("facilidades: vazio some e a ordem de primeira aparicao e preservada", () => {
    expect(normalizeFacilitySelection(["", "   ", "estacionamento", "wifi"])).toEqual(["estacionamento", "wifi"]);
    expect(normalizeFacilitySelection([])).toEqual([]);
  });
  it("facilidades: isSelected enxerga rotulo/variante gravados", () => {
    expect(isFacilitySelected(["Wi-Fi Grátis"], "wifi")).toBe(true);
    expect(isFacilitySelected([" WIFI "], "wifi")).toBe(true);
    expect(isFacilitySelected(["estacionamento"], "wifi")).toBe(false);
    expect(isFacilitySelected([], "wifi")).toBe(false);
  });
  it("facilidades: toggle sobre rotulo DESMARCA (nao adiciona o id ao lado)", () => {
    expect(toggleFacilitySelection(["Wi-Fi Grátis"], "wifi")).toEqual([]);
    expect(toggleFacilitySelection(["wifi", "Wi-Fi Grátis"], "wifi")).toEqual([]);
  });
  it("facilidades: toggle de nao-selecionado adiciona o id uma vez so, ja normalizado", () => {
    expect(toggleFacilitySelection([], "wifi")).toEqual(["wifi"]);
    expect(toggleFacilitySelection(["Piscina"], "wifi")).toEqual(["Piscina", "wifi"]);
    expect(toggleFacilitySelection(["Estacionamento"], "wifi")).toEqual(["estacionamento", "wifi"]);
  });
  it("modos: selecao gravada como rotulo/variante canoniza pro id", () => {
    expect(normalizeServiceModeSelection(["Delivery"])).toEqual(["delivery"]);
    expect(normalizeServiceModeSelection([" DELIVERY ", "atendimento presencial"])).toEqual(["delivery", "presencial"]);
    expect(normalizeServiceModeSelection(["delivery", "Delivery", " DELIVERY "])).toEqual(["delivery"]);
  });
  it("modos: declarado preservado, vazio some, ordem preservada", () => {
    expect(normalizeServiceModeSelection(["  Balcão  ", "", "online"])).toEqual(["Balcão", "online"]);
    expect(normalizeServiceModeSelection([])).toEqual([]);
  });
  it("modos: isSelected e toggle enxergam o rotulo gravado (sem duplicar)", () => {
    expect(isServiceModeSelected(["Delivery"], "delivery")).toBe(true);
    expect(isServiceModeSelected(["retirada"], "delivery")).toBe(false);
    expect(toggleServiceModeSelection(["Delivery"], "delivery")).toEqual([]);
    expect(toggleServiceModeSelection([], "delivery")).toEqual(["delivery"]);
    expect(toggleServiceModeSelection(["Retirada"], "delivery")).toEqual(["retirada", "delivery"]);
  });
  it("fiação: FacilitiesSelector nao compara a selecao crua com o id", () => {
    const selector = readFileSync(
      "src/core/business/components/settings/FacilitiesSelector.tsx", "utf8");
    expect(selector).toContain("normalizeFacilitySelection");
    expect(selector).toContain("toggleFacilitySelection");
    expect(selector).not.toContain("selected.includes(");
  });
  it("fiação: ServiceModesSelector nao compara a selecao crua nem busca modo exato", () => {
    const selector = readFileSync(
      "src/core/business/components/settings/ServiceModesSelector.tsx", "utf8");
    expect(selector).toContain("normalizeServiceModeSelection");
    expect(selector).toContain("toggleServiceModeSelection");
    expect(selector).toContain("serviceModeSupportAreas");
    expect(selector).not.toContain("selected.includes(");
    expect(selector).not.toContain("m.id === mode");
  });
  it("fiação: barrel de constantes exporta os puros de selecao", () => {
    const barrel = readFileSync("src/core/business/constants/index.ts", "utf8");
    expect(barrel).toContain("normalizeFacilitySelection");
    expect(barrel).toContain("toggleFacilitySelection");
    expect(barrel).toContain("normalizeServiceModeSelection");
    expect(barrel).toContain("toggleServiceModeSelection");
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


describe("editor de redes sociais resolve a plataforma pelo SSOT (onda34)", () => {
  // Candidato registrado na onda33: o SocialMediaEditor buscava a config
  // da plataforma com SOCIAL_PLATFORMS.find((p) => p.id === platform)
  // EXATO dentro do componente, duplicando a busca do SSOT — que desde a
  // onda31 resolve por id OU rotulo normalizado (getSocialPlatformById).
  // A guarda de existencia do handleChange (`if (!platformConfig)
  // return`) recusava em silencio qualquer chave fora do id exato:
  // rotulo/variante de legado ou metadata ("Instagram", " INSTAGRAM ",
  // "twitter / x") perdia a edicao, sem validacao nem onChange. A
  // correcao troca o find do componente pelo resolver canonizado do
  // SSOT; a iteracao do catalogo (SOCIAL_PLATFORMS.map da renderizacao)
  // segue legitima e nao e busca.
  it("guarda do editor: chave como rotulo/variante resolve a plataforma", () => {
    expect(getSocialPlatformById("Instagram")?.id).toBe("instagram");
    expect(getSocialPlatformById(" INSTAGRAM ")?.id).toBe("instagram");
    expect(getSocialPlatformById("twitter / x")?.id).toBe("twitter");
    expect(getSocialPlatformById("Twitter / X")?.prefix).toBe("@");
    expect(getSocialPlatformById("YouTube")?.id).toBe("youtube");
  });
  it("guarda do editor: desconhecida/vazia segue recusada (undefined)", () => {
    expect(getSocialPlatformById("plataforma-inexistente")).toBeUndefined();
    expect(getSocialPlatformById("")).toBeUndefined();
    expect(getSocialPlatformById("   ")).toBeUndefined();
  });
  it("fiação: SocialMediaEditor usa o resolver do SSOT, sem find exato", () => {
    const editor = readFileSync(
      "src/core/business/components/settings/SocialMediaEditor.tsx", "utf8");
    expect(editor).toContain("getSocialPlatformById");
    expect(editor).not.toContain("SOCIAL_PLATFORMS.find(");
    expect(editor).not.toContain(".find((p) => p.id ===");
  });
  it("fiação: a renderizacao segue iterando o catalogo (map nao e busca)", () => {
    const editor = readFileSync(
      "src/core/business/components/settings/SocialMediaEditor.tsx", "utf8");
    expect(editor).toContain("SOCIAL_PLATFORMS.map(");
  });
  it("fiação: barrel de constantes exporta o resolver da onda34", () => {
    const barrel = readFileSync("src/core/business/constants/index.ts", "utf8");
    expect(barrel).toContain("getSocialPlatformById");
  });
});

describe("reports de corrida fail-closed (onda35)", () => {
  // Nova superficie auditada: RideReportsService mapeava a linha gravada
  // com casts crus (as ReportStatus/ReportSeverity/ReportType/
  // ReporterType) — qualquer string virava enum oficial. Na fila de
  // moderacao (AdminReportsPassageiros), status fora do contrato rendia
  // selo vazio (os rotulos sao condicionais por status) e nenhum botao de
  // acao (as acoes so existem para pending/under_review) — report
  // impossivel de tratar; severidade suja era exibida crua em maiusculas;
  // tipo fora do contrato rendia rotulo undefined; coordenadas 999/NaN/
  // meio-par passavam como localizacao; e getReportStats contava a linha
  // suja no total mas em nenhum balde (total != soma dos baldes).
  const validRow = {
    id: "rep-1",
    ride_id: "ride-1",
    reporter_profile_id: "profile-1",
    reporter_type: "passenger",
    report_type: "safety_concern",
    severity: "high",
    status: "pending",
    title: "Corrida insegura",
    description: "Descricao do problema",
    evidence_urls: [" https://example.com/foto.jpg ", "https://example.com/foto.jpg", ""],
    location_lat: -12.97,
    location_lng: -38.5,
    reported_at: "2026-04-19T10:00:00Z",
    reviewed_by: null,
    reviewed_at: null,
    resolution_notes: null,
    admin_notes: null,
    created_at: "2026-04-19T10:00:00Z",
    updated_at: "2026-04-19T10:00:00Z",
  };

  it("puro: enums so entram como literal exato do contrato", () => {
    expect(normalizeReportStatus("pending")).toBe("pending");
    expect(normalizeReportStatus("under_review")).toBe("under_review");
    expect(normalizeReportStatus("open")).toBeNull();
    expect(normalizeReportStatus("PENDING")).toBeNull();
    expect(normalizeReportStatus(" pending ")).toBeNull();
    expect(normalizeReportStatus(null)).toBeNull();
    expect(normalizeReportSeverity("critical")).toBe("critical");
    expect(normalizeReportSeverity("urgent")).toBeNull();
    expect(normalizeReportType("fraud_suspicion")).toBe("fraud_suspicion");
    expect(normalizeReportType("spam")).toBeNull();
    expect(normalizeReporterType("driver")).toBe("driver");
    expect(normalizeReporterType("system")).toBeNull();
  });

  it("puro: linha provada resolve com evidencias saneadas e par provado", () => {
    const resolved = resolveRideReportRow(validRow);
    expect(resolved?.status).toBe("pending");
    expect(resolved?.severity).toBe("high");
    expect(resolved?.evidence_urls).toEqual(["https://example.com/foto.jpg"]);
    expect(resolved?.location_lat).toBe(-12.97);
    expect(resolved?.location_lng).toBe(-38.5);
    expect(resolved?.reviewed_by).toBeUndefined();
  });

  it("puro: qualquer enum nao provado tira a linha da superficie", () => {
    expect(resolveRideReportRow({ ...validRow, status: "open" })).toBeNull();
    expect(resolveRideReportRow({ ...validRow, severity: "urgent" })).toBeNull();
    expect(resolveRideReportRow({ ...validRow, report_type: "spam" })).toBeNull();
    expect(resolveRideReportRow({ ...validRow, reporter_type: "system" })).toBeNull();
    expect(resolveRideReportRow({ ...validRow, id: "" })).toBeNull();
  });

  it("puro: coordenadas fora do globo/meio-par viram ausencia, nunca local", () => {
    const offGlobe = resolveRideReportRow({ ...validRow, location_lat: 999 });
    expect(offGlobe?.location_lat).toBeUndefined();
    expect(offGlobe?.location_lng).toBeUndefined();
    const halfPair = resolveRideReportRow({ ...validRow, location_lng: null });
    expect(halfPair?.location_lat).toBeUndefined();
    expect(halfPair?.location_lng).toBeUndefined();
    const nanPair = resolveRideReportRow({ ...validRow, location_lat: Number.NaN });
    expect(nanPair?.location_lat).toBeUndefined();
  });

  it("puro: evidencias nao-string/nao-lista viram ausencia", () => {
    const dirty = resolveRideReportRow({
      ...validRow,
      evidence_urls: [42, null, " https://example.com/a.png "],
    });
    expect(dirty?.evidence_urls).toEqual(["https://example.com/a.png"]);
    const notList = resolveRideReportRow({ ...validRow, evidence_urls: "https://x" });
    expect(notList?.evidence_urls).toBeUndefined();
  });

  it("fiação: RideReportsService usa a barreira, sem cast cru de enum", () => {
    const service = readFileSync(
      "src/core/mobility/services/RideReportsService.ts", "utf8");
    expect(service).toContain("resolveRideReportRow(row)");
    expect(service).not.toContain("as ReporterType");
    expect(service).not.toContain("as ReportType");
    expect(service).not.toContain("as ReportSeverity");
    expect(service).not.toContain("as ReportStatus");
    // Estatisticas contam so linhas provadas, no total e nos baldes
    expect(service).toContain("normalizeReportStatus(report.status)");
    expect(service).toContain("total: proven.length");
  });
});

describe("pontos de embarque recentes fail-closed (onda36)", () => {
  // Superficie registrada na onda35: BoardingPointService mapeava as
  // linhas da leitura de embarques recentes (ride_requests + join de
  // locations) com cast integral
  // "(data ?? []) as unknown as RecentPickupLocationRow[]" — nenhuma prova
  // por campo: nome nao-string entrava no resumo e no classificador de
  // tipo, full_name nao-string virava o endereco exibido, id nao-string
  // virava chave de agregacao e o join era confiado em qualquer forma
  // (objeto, lista ou escalar).
  const validRow = {
    pickup_location_id: "loc-1",
    pickup_location: {
      id: "loc-1",
      name: "Mercado Central",
      full_name: "Mercado Central, Rua A, 100",
      type: "mercado",
      geographic_path: "Brasil > Bahia > Salvador",
    },
  };

  it("puro: linha provada resolve com os campos do join saneados", () => {
    const resolved = resolveRecentPickupLocationRow(validRow);
    expect(resolved?.pickupLocationId).toBe("loc-1");
    expect(resolved?.location.name).toBe("Mercado Central");
    expect(resolved?.location.fullName).toBe("Mercado Central, Rua A, 100");
    expect(resolved?.location.type).toBe("mercado");
    expect(resolved?.location.geographicPath).toBe("Brasil > Bahia > Salvador");
    expect(resolved && resolveBoardingPointLocationId(resolved)).toBe("loc-1");
  });

  it("puro: join em lista resolve pelo primeiro elemento provado", () => {
    const resolved = resolveRecentPickupLocationRow({
      pickup_location_id: null,
      pickup_location: [validRow.pickup_location],
    });
    expect(resolved?.pickupLocationId).toBeNull();
    expect(resolved?.location.name).toBe("Mercado Central");
    // Sem pickup_location_id, a chave de agregacao cai pro id provado do join
    expect(resolved && resolveBoardingPointLocationId(resolved)).toBe("loc-1");
  });

  it("puro: join sem nome provado tira a linha da superficie", () => {
    expect(resolvePickupLocationJoin(null)).toBeNull();
    expect(resolvePickupLocationJoin(undefined)).toBeNull();
    expect(resolvePickupLocationJoin("Mercado Central")).toBeNull();
    expect(resolvePickupLocationJoin([])).toBeNull();
    expect(resolvePickupLocationJoin({ name: "" })).toBeNull();
    expect(resolvePickupLocationJoin({ name: 42 })).toBeNull();
    expect(resolvePickupLocationJoin({ name: null })).toBeNull();
    expect(resolveRecentPickupLocationRow(null)).toBeNull();
    expect(resolveRecentPickupLocationRow("linha")).toBeNull();
    expect(
      resolveRecentPickupLocationRow({ pickup_location_id: "loc-1", pickup_location: null }),
    ).toBeNull();
  });

  it("puro: campo opcional sujo vira ausencia, nunca valor coagido", () => {
    const resolved = resolveRecentPickupLocationRow({
      pickup_location_id: 42,
      pickup_location: {
        id: { nested: true },
        name: "Padaria do Bairro",
        full_name: 123,
        type: ["padaria"],
        geographic_path: "",
      },
    });
    expect(resolved?.pickupLocationId).toBeNull();
    expect(resolved?.location.id).toBeUndefined();
    expect(resolved?.location.fullName).toBeUndefined();
    expect(resolved?.location.type).toBeUndefined();
    expect(resolved?.location.geographicPath).toBeUndefined();
    // Sem id provado em nenhuma das duas fontes, nao ha chave de agregacao
    expect(resolved && resolveBoardingPointLocationId(resolved)).toBeNull();
  });

  it("puro: lista resolve so as linhas provadas; nao-lista vira vazia", () => {
    const rows = resolveRecentPickupLocationRows([
      validRow,
      { pickup_location_id: "loc-2", pickup_location: { name: 7 } },
      null,
      { pickup_location_id: null, pickup_location: [{ name: "Praça da Sé" }] },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].location.name).toBe("Mercado Central");
    expect(rows[1].location.name).toBe("Praça da Sé");
    expect(resolveRecentPickupLocationRows(null)).toEqual([]);
    expect(resolveRecentPickupLocationRows(undefined)).toEqual([]);
    expect(resolveRecentPickupLocationRows({})).toEqual([]);
  });

  it("puro: limite do resumo so aceita positivo finito, senao o padrao", () => {
    expect(normalizeBoardingPointLimit(20)).toBe(20);
    expect(normalizeBoardingPointLimit(3.9)).toBe(3);
    expect(normalizeBoardingPointLimit(0)).toBe(20);
    expect(normalizeBoardingPointLimit(-5)).toBe(20);
    expect(normalizeBoardingPointLimit(Number.NaN)).toBe(20);
    expect(normalizeBoardingPointLimit(Number.POSITIVE_INFINITY)).toBe(20);
    expect(normalizeBoardingPointLimit("20")).toBe(20);
    expect(normalizeBoardingPointLimit(undefined)).toBe(20);
  });

  it("fiação: BoardingPointService usa a barreira, sem cast integral", () => {
    const service = readFileSync(
      "src/core/mobility/services/BoardingPointService.ts", "utf8");
    expect(service).toContain("resolveRecentPickupLocationRows(data)");
    expect(service).toContain("resolveBoardingPointLocationId(row)");
    expect(service).toContain("normalizeBoardingPointLimit(limit)");
    expect(service).not.toContain("as unknown as");
    expect(service).not.toContain("interface RecentPickupLocationRow");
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

describe("chat de corrida queries/mutations fail-closed (onda38)", () => {
  // Superficie registrada na onda37: a barreira fechou o realtime, mas os
  // caminhos de query/mutation seguiam confiando so no generico do
  // cliente local — getMessages devolvia as linhas como ChatMessage sem
  // provar campo nenhum, getChatByRideId idem pra linha do chat, e os
  // retornos jsonb das RPCs de sendMessage/createChat viravam
  // ChatMessage/RideChat oficiais sem prova. O id do chat chaveia a
  // assinatura de realtime e a query de mensagens no useRideChat, e a
  // mensagem devolvida pelo envio entra direto no mergeMessages (dedupe
  // por id, ordenacao por created_at) — os mesmos consumidores da
  // onda37, alimentados por linhas nao provadas.
  const validChatRow = {
    id: "chat-1",
    ride_id: "ride-1",
    created_at: "2026-04-19T10:00:00Z",
    updated_at: "2026-04-19T10:05:00Z",
  };

  it("puro: linha do chat provada resolve com todos os campos do contrato", () => {
    expect(resolveRideChatRow(validChatRow)).toEqual({
      id: "chat-1",
      ride_id: "ride-1",
      created_at: "2026-04-19T10:00:00Z",
      updated_at: "2026-04-19T10:05:00Z",
    });
  });

  it("puro: identificador nao provado tira a linha da superficie", () => {
    expect(resolveRideChatRow(null)).toBeNull();
    expect(resolveRideChatRow("linha")).toBeNull();
    expect(resolveRideChatRow([])).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, id: "" })).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, id: 42 })).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, ride_id: null })).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, ride_id: "" })).toBeNull();
  });

  it("puro: datas nao analisaveis tiram a linha da superficie", () => {
    expect(resolveRideChatRow({ ...validChatRow, created_at: "" })).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, created_at: "nao-e-data" })).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, created_at: 1713434400 })).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, updated_at: null })).toBeNull();
    expect(resolveRideChatRow({ ...validChatRow, updated_at: {} })).toBeNull();
  });

  it("fiação: queries provam as mensagens e o chat antes de devolver", () => {
    const queries = readFileSync(
      "src/core/mobility/services/chat.queries.ts", "utf8");
    expect(queries).toContain("resolveChatMessageRow(row)");
    expect(queries).toContain("message.chat_id === chatId");
    expect(queries).toContain("resolveRideChatRow(data)");
    expect(queries).toContain("chat.ride_id !== rideId");
    expect(queries).not.toContain("as unknown as ChatMessage");
    expect(queries).not.toContain("as unknown as RideChat");
  });

  it("fiação: mutations provam a linha devolvida pela RPC ou falham honestas", () => {
    const mutations = readFileSync(
      "src/core/mobility/services/chat.mutations.ts", "utf8");
    expect(mutations).toContain("resolveChatMessageRow(data)");
    expect(mutations).toContain("resolveRideChatRow(data)");
    expect(mutations).toContain("chat.ride_id !== rideId");
    expect(mutations).toContain("Resposta invalida ao enviar mensagem");
    expect(mutations).toContain("Resposta invalida ao criar chat");
    expect(mutations).not.toContain("as unknown as ChatMessage");
    expect(mutations).not.toContain("as unknown as RideChat");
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

describe("identidade do motorista (leitura comum) fail-closed (onda40)", () => {
  // Candidato registrado na onda39: o caminho comum da identidade,
  // MobilityRuntimeService.getDriverData, tipava a linha de driver_data
  // so pelo generico declarado na chamada local
  // (db.from<DriverDataRecord>) e a devolvia crua com
  // `return data || null`. O generico e declaracao, nao prova: a mesma
  // linha suja que a onda39 fechou no bootstrap admin passava por aqui —
  // can_do_delivery em texto ("false" e truthy) decidia a autorizacao
  // de entrega em MotoboyAuthorizationService.canOperateDelivery, e
  // rating/contadores sujos viravam a identidade que o hook da sessao
  // adota e as estatisticas exibidas.
  const identityRow = {
    profile_id: "profile-1",
    is_verified: true,
    subscription_active: true,
    rating: 4.8,
    total_rides: 31,
    total_rides_completed: 29,
    total_rides_cancelled: 2,
    acceptance_rate: 93.5,
    cancellation_rate: 6.4,
    license_number: "CNH-123",
    license_category: "AB",
    license_expiry: "2027-05-01",
    license_state: "BA",
    vehicle_type: "moto",
    vehicle_plate: "ABC1D23",
    vehicle_model: "CG 160",
    vehicle_year: 2022,
    vehicle_color: "preta",
    documents_verified: true,
    documents_verified_at: "2026-04-19T10:00:00Z",
    background_check_status: "approved",
    background_check_date: "2026-04-19T10:00:00Z",
    can_do_delivery: true,
    can_do_rides: true,
    created_at: "2026-04-19T10:00:00Z",
    updated_at: "2026-04-19T10:00:00Z",
  };

  it("puro: a projecao de identidade (sem o trio de presenca) resolve inteira", () => {
    // DRIVER_RUNTIME_IDENTITY_SELECT nao busca is_online/is_available/
    // last_location_update de proposito (presenca e de
    // driver_availability, fronteira G90): a barreira os devolve como
    // ausencia e o withCanonicalAvailability do hook os sobrescreve
    // canonicamente a partir da tabela de presenca.
    const resolved = resolveDriverDataRecord(identityRow);
    expect(resolved?.profile_id).toBe("profile-1");
    expect(resolved?.can_do_delivery).toBe(true);
    expect(resolved?.can_do_rides).toBe(true);
    expect(resolved?.rating).toBe(4.8);
    expect(resolved?.total_rides).toBe(31);
    expect(resolved?.is_online).toBeNull();
    expect(resolved?.is_available).toBeNull();
    expect(resolved?.last_location_update).toBeNull();
  });

  it("puro: capacidade em texto nao vira autorizacao na leitura comum", () => {
    // "false" em texto e truthy: sem a barreira, o canOperateDelivery
    // autorizava a entrega de quem esta desabilitado na linha suja
    const resolved = resolveDriverDataRecord({
      ...identityRow,
      can_do_delivery: "false",
      can_do_rides: "true",
      rating: 99,
      total_rides: -1,
    });
    expect(resolved?.can_do_delivery).toBeNull();
    expect(resolved?.can_do_rides).toBeNull();
    expect(resolved?.rating).toBeNull();
    expect(resolved?.total_rides).toBeNull();
  });

  it("fiação: getDriverData devolve a linha provada pela barreira, nao a crua", () => {
    const service = readFileSync(
      "src/core/mobility/services/MobilityRuntimeService.ts", "utf8");
    const start = service.indexOf("async getDriverData(identifier: string)");
    const end = service.indexOf("async updateDriverData(", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const reader = service.slice(start, end);
    expect(reader).toContain("resolveDriverDataRecord(data)");
    expect(reader).not.toContain("return data || null");
    expect(service).toContain(
      "import { resolveDriverDataRecord } from \"./driverDataRecord\";");
  });
});

describe("identidade do motorista (update via RPC) fail-closed (onda41)", () => {
  // Candidato nº 1 registrado na onda40: o ultimo nascimento sem prova
  // do registro do motorista neste servico. updateDriverData devolvia o
  // `data` da RPC update_owned_driver_data tipado so pelo generico
  // declarado na chamada local (db.rpc<DriverDataRecord>) — generico e
  // declaracao, nao prova. A resposta da RPC virava a identidade
  // oficial devolvida ao chamador com os mesmos furos das ondas 39/40:
  // can_do_delivery em texto ("false" e truthy) decidindo autorizacao,
  // rating sujo e contadores fracionarios/negativos como estatistica.
  const rpcRow = {
    profile_id: "profile-1",
    is_online: true,
    is_available: true,
    is_verified: true,
    is_suspended: false,
    subscription_active: true,
    documents_verified: true,
    documents_verified_at: "2026-04-19T10:00:00Z",
    can_do_rides: true,
    can_do_delivery: true,
    rating: 4.8,
    total_rides: 31,
    total_rides_completed: 29,
    total_rides_cancelled: 2,
    acceptance_rate: 93.5,
    cancellation_rate: 6.4,
    vehicle_year: 2022,
    license_number: "CNH-123",
    license_category: "AB",
    license_state: "BA",
    license_expiry: "2027-05-01",
    vehicle_type: "moto",
    vehicle_plate: "ABC1D23",
    vehicle_model: "CG 160",
    vehicle_color: "preta",
    background_check_status: "approved",
    background_check_date: "2026-04-19T10:00:00Z",
    last_location_update: "2026-04-19T10:00:00Z",
    created_at: "2026-04-19T10:00:00Z",
    updated_at: "2026-04-19T10:00:00Z",
  };

  it("puro: a linha devolvida pela RPC de update resolve inteira", () => {
    const resolved = resolveDriverDataRecord(rpcRow);
    expect(resolved?.profile_id).toBe("profile-1");
    expect(resolved?.can_do_delivery).toBe(true);
    expect(resolved?.rating).toBe(4.8);
    expect(resolved?.total_rides).toBe(31);
    expect(resolved?.vehicle_plate).toBe("ABC1D23");
  });

  it("puro: resposta suja da RPC nao vira identidade no update", () => {
    const resolved = resolveDriverDataRecord({
      ...rpcRow,
      can_do_delivery: "false",
      rating: "4.9",
      total_rides: 2.7,
    });
    expect(resolved?.can_do_delivery).toBeNull();
    expect(resolved?.rating).toBeNull();
    expect(resolved?.total_rides).toBeNull();
    expect(
      resolveDriverDataRecord({ ...rpcRow, profile_id: 42 }),
    ).toBeNull();
    expect(resolveDriverDataRecord(null)).toBeNull();
  });

  it("fiação: updateDriverData devolve a resposta da RPC provada pela barreira, nao a crua", () => {
    const service = readFileSync(
      "src/core/mobility/services/MobilityRuntimeService.ts", "utf8");
    const start = service.indexOf("async updateDriverData(");
    const end = service.indexOf("async checkSuspensionExpiry(", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const updater = service.slice(start, end);
    expect(updater).toContain("resolveDriverDataRecord(data)");
    expect(updater).not.toContain("return data;");
  });
});

describe("resumo do motorista (DriverService) fail-closed (onda42)", () => {
  // Candidato registrado na onda41: DriverService.getDriverProfile
  // adotava o unknown da projecao estreita de 6 campos de
  // MobilityQueries.getDriverData com cast integral
  // (`as DriverDataRecord | null`) — o tipo declarava o registro
  // inteiro de driver_data e nenhum campo era provado: is_verified em
  // texto ("false" e truthy) passava pelo `?? false` do mapper e virava
  // o selo booleano do perfil, created_at/updated_at crus viravam as
  // datas oficiais e a linha de outro perfil nao era recusada.
  // Contrato parcial decidido nesta onda: a projecao so promete
  // profile_id, rating, total_rides, is_verified, created_at e
  // updated_at — o resolvedor prova exatamente esses 6 campos contra o
  // perfil pedido, e nenhum campo fora da projecao nasce no resumo.
  const summaryRow = {
    profile_id: "profile-1",
    rating: 4.8,
    total_rides: 31,
    is_verified: true,
    created_at: "2026-04-19T10:00:00Z",
    updated_at: "2026-04-19T11:00:00Z",
  };

  it("puro: a linha da projecao resolve exatamente nos 6 campos do contrato", () => {
    expect(resolveDriverDataSummary(summaryRow, "profile-1")).toEqual(
      summaryRow,
    );
  });

  it("puro: campo fora do contrato nao nasce no resumo", () => {
    const resolved = resolveDriverDataSummary(
      { ...summaryRow, can_do_delivery: true, vehicle_plate: "ABC1D23" },
      "profile-1",
    );
    expect(resolved).toEqual(summaryRow);
    expect(resolved).not.toHaveProperty("can_do_delivery");
    expect(resolved).not.toHaveProperty("vehicle_plate");
  });

  it("puro: campo sujo do resumo vira ausencia, nunca valor coagido", () => {
    const resolved = resolveDriverDataSummary(
      {
        ...summaryRow,
        rating: 99,
        total_rides: 2.7,
        is_verified: "false",
        created_at: "nao-e-data",
        updated_at: 42,
      },
      "profile-1",
    );
    expect(resolved).toEqual({
      profile_id: "profile-1",
      rating: null,
      total_rides: null,
      is_verified: null,
      created_at: null,
      updated_at: null,
    });
  });

  it("puro: sem profile_id provado do perfil pedido nao ha resumo", () => {
    expect(resolveDriverDataSummary(summaryRow, "profile-2")).toBeNull();
    expect(
      resolveDriverDataSummary({ ...summaryRow, profile_id: "" }, "profile-1"),
    ).toBeNull();
    expect(
      resolveDriverDataSummary({ ...summaryRow, profile_id: 42 }, "profile-1"),
    ).toBeNull();
    expect(resolveDriverDataSummary(null, "profile-1")).toBeNull();
    expect(resolveDriverDataSummary("linha", "profile-1")).toBeNull();
    expect(resolveDriverDataSummary([], "profile-1")).toBeNull();
  });

  it("fiação: getDriverProfile prova o resumo pela barreira, sem cast integral", () => {
    const service = readFileSync(
      "src/core/mobility/services/DriverService.ts", "utf8");
    const start = service.indexOf("async getDriverProfile(");
    const end = service.indexOf("async getDriverStats(", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const profile = service.slice(start, end);
    expect(profile).toContain("resolveDriverDataSummary(");
    expect(profile).not.toContain("as DriverDataRecord");
  });
});
