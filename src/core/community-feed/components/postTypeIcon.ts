import type { ElementType } from "react";
import { ChartColumn, CircleHelp, HandHelping } from "lucide-react";

import { POST_TYPE_CONFIG } from "@/shared/constants/postTypeConfig";

/** Onde o ícone geral confunde: ajuda, pergunta e enquete pareciam grupo ou erro. */
const ICONS: ReadonlyMap<string, ElementType> = new Map<string, ElementType>([
  ...Object.entries(POST_TYPE_CONFIG).map(
    ([type, { icon }]) => [type, icon] as const,
  ),
  ["favor", HandHelping],
  ["pergunta", CircleHelp],
  ["enquete", ChartColumn],
]);

export function getPostTypeIcon(type: string): ElementType | null {
  return ICONS.get(type) ?? null;
}
