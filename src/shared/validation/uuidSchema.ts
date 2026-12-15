import { z } from "zod/v3";
import { isValidUUID } from "@/shared/utils/validation";

/**
 * Schema Zod canônico de UUID (decisão 2026-12-14).
 *
 * Não usar `z.string().uuid`: o `.uuid` do zod/v3 (pacote zod 4.x)
 * aceita o UUID nil (`0000...0`) e o max (`ffff...f`), que são
 * sentinelas reservadas, não IDs reais — um `targetId`/`location_id`
 * nil passava na validação do cliente e só falhava (ou pior, casava
 * com placeholder) depois. Este schema delega ao formato canônico de
 * `src/shared/utils/validation.ts`: hex hifenizado 8-4-4-4-12 de
 * qualquer versão/variante (IDs semeados fora de v1-v5 continuam
 * válidos), rejeitando nil/max.
 *
 * A trava `tests/architecture/zod-uuid-canonical.test.ts` reprova
 * `.uuid` novo em `src/`.
 */
export function uuidSchema(message = "ID inválido", requiredError?: string) {
  return z
    .string(requiredError ? { required_error: requiredError } : undefined)
    .refine(isValidUUID, { message });
}
