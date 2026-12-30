import { describe, expect, it } from "vitest";
import {
  isExactRideReportModerationAck,
  normalizeRideReportModerationStatus,
} from "../rideReport";

/**
 * Onda 336A — ack da moderacao de denuncias de corridas.
 * A RPC `moderate_ride_report` devolve a linha; o servico descartava `data`
 * e qualquer resposta sem erro virava "Report atualizado" + dialogo fechado.
 */
const command = {
  reportId: "report-1",
  status: "resolved" as const,
  resolutionNotes: "resolvido com o passageiro",
  adminNotes: null,
};
const ack = {
  id: "report-1",
  status: "resolved",
  resolution_notes: "resolvido com o passageiro",
  admin_notes: null,
};

describe("isExactRideReportModerationAck (onda336a)", () => {
  it("aceita so o ack exato id+status+notas do alvo", () => {
    expect(isExactRideReportModerationAck(ack, command)).toBe(true);
    expect(
      isExactRideReportModerationAck(
        { ...ack, status: "dismissed", resolution_notes: null, admin_notes: "spam" },
        { ...command, status: "dismissed", resolutionNotes: null, adminNotes: "spam" },
      ),
    ).toBe(true);
  });

  it("recusa ack ausente, array ou de outro report", () => {
    expect(isExactRideReportModerationAck(null, command)).toBe(false);
    expect(isExactRideReportModerationAck(undefined, command)).toBe(false);
    expect(isExactRideReportModerationAck([ack], command)).toBe(false);
    expect(isExactRideReportModerationAck({ ...ack, id: "report-2" }, command)).toBe(false);
    expect(isExactRideReportModerationAck({ ...ack, id: undefined }, command)).toBe(false);
  });

  it("recusa status divergente, anterior ou fora do contrato", () => {
    expect(isExactRideReportModerationAck({ ...ack, status: "under_review" }, command)).toBe(false);
    expect(isExactRideReportModerationAck({ ...ack, status: "pending" }, command)).toBe(false);
    expect(isExactRideReportModerationAck({ ...ack, status: "RESOLVED" }, command)).toBe(false);
  });

  it("recusa notas divergentes ou ausentes (limpar nota tambem e comando)", () => {
    expect(isExactRideReportModerationAck({ ...ack, resolution_notes: null }, command)).toBe(false);
    expect(isExactRideReportModerationAck({ ...ack, resolution_notes: "outra" }, command)).toBe(false);
    expect(isExactRideReportModerationAck({ ...ack, admin_notes: "interna" }, command)).toBe(false);
    const { admin_notes: _omit, ...semAdminNotes } = ack;
    expect(isExactRideReportModerationAck(semAdminNotes, command)).toBe(false);
  });
});

describe("normalizeRideReportModerationStatus (onda336a)", () => {
  it("so status de moderacao exatos; pending nao e comando", () => {
    expect(normalizeRideReportModerationStatus("under_review")).toBe("under_review");
    expect(normalizeRideReportModerationStatus("resolved")).toBe("resolved");
    expect(normalizeRideReportModerationStatus("dismissed")).toBe("dismissed");
    expect(normalizeRideReportModerationStatus("pending")).toBeNull();
    expect(normalizeRideReportModerationStatus("closed")).toBeNull();
    expect(normalizeRideReportModerationStatus("")).toBeNull();
    expect(normalizeRideReportModerationStatus(null)).toBeNull();
  });
});
