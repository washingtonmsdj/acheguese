import type {
  AIActionContext,
  AIActionHandlerResult,
  AIIntent,
  AIIntentType,
} from "../domain/types";

export interface IActionHandler {
  readonly type: AIIntentType;
  execute(intent: AIIntent, context: AIActionContext): Promise<AIActionHandlerResult>;
}
