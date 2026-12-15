import { z } from "zod/v3";
import { uuidSchema } from "@/shared/validation/uuidSchema";

export const eventCheckinQrSchema = z.object({
  eventId: uuidSchema(),
  checkinCode: uuidSchema(),
  profileId: uuidSchema().optional(),
  profile_id: uuidSchema().optional(),
  timestamp: z.string().optional(),
});

export type EventCheckinQrPayload = z.infer<typeof eventCheckinQrSchema>;

export function parseEventCheckinQrPayload(input: unknown): EventCheckinQrPayload {
  return eventCheckinQrSchema.parse(input);
}

