/**
 * AdminMotoristasEmptySection
 *
 * Empty state quando nenhum motorista passa pelo filtro/busca ativos.
 * Vazio por busca é atribuído à busca (com saída), nunca afirmado como
 * ausência de motoristas no status; código interno do filtro não vaza.
 */

import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Car } from "lucide-react";
import { DRIVER_FILTER_LABELS } from "./types";
import type { AdminMotoristasEmptySectionProps } from "./types";

export function AdminMotoristasEmptySection({
  filter,
  search,
  onClearSearch,
}: AdminMotoristasEmptySectionProps) {
  const query = typeof search === "string" ? search.trim() : "";
  const filterLabel = DRIVER_FILTER_LABELS[filter] ?? null;

  const message = query
    ? filter !== "all" && filterLabel
      ? `Nenhum motorista entre os ${filterLabel.toLowerCase()} corresponde à busca "${query}".`
      : `Nenhum motorista corresponde à busca "${query}".`
    : filter === "all"
      ? "Não há motoristas cadastrados."
      : filterLabel
        ? `Não há motoristas ${filterLabel.toLowerCase()}.`
        : "Nenhum motorista encontrado para o filtro selecionado.";

  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center py-12">
        <Car className="h-16 w-16 text-muted-foreground/30 mb-4" aria-hidden="true" />
        <h3 className="text-lg font-semibold mb-2">Nenhum motorista encontrado</h3>
        <p className="text-muted-foreground text-center text-sm">{message}</p>
        {query ? (
          <Button variant="outline" size="sm" className="mt-4" onClick={onClearSearch}>
            Limpar busca
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
