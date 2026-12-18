import { describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeNullableSupabaseBroker: invoke,
}));

import {
  canMessageLead,
  canQuoteLead,
  professionalNotificationKey,
} from "../professionalLeadNotificationGate";
import { ProfessionalNotificationBrokerService } from "@/core/notifications/services/ProfessionalNotificationBrokerService";

describe("notificação profissional — contenção client-only", () => {
  it("lead cancelado/arquivado não recebe mensagem nem proposta", () => {
    expect(canMessageLead("cancelled")).toBe(false);
    expect(canMessageLead("archived")).toBe(false);
    expect(canMessageLead("completed")).toBe(true);
    expect(canQuoteLead("new")).toBe(true);
    expect(canQuoteLead("quoted")).toBe(true);
    expect(canQuoteLead("scheduled")).toBe(false);
    expect(canQuoteLead("cancelled")).toBe(false);
  });

  it("replay do mesmo id na sessão não redispara a Edge", async () => {
    await ProfessionalNotificationBrokerService.notifyLeadMessage("msg-1");
    await ProfessionalNotificationBrokerService.notifyLeadMessage("msg-1");
    await ProfessionalNotificationBrokerService.notifyLeadQuote("msg-1");
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(professionalNotificationKey("leadMessage", "msg-1")).toBe(
      "professional:leadMessage:msg-1",
    );
  });
});
