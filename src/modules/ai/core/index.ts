/**
 * AI Platform — API pública (SSOT)
 *
 * Importe daqui em qualquer módulo:
 *   import { aiClient, AI_MODELS } from "@/modules/ai/core";
 */
export * from "./domain/types";
export * from "./domain/models";
export { aiClient, AiClient } from "./client/aiClient";
