/**
 * AdminPagination - Componente reutilizável para paginação
 */

import React from "react";
import { Button } from "@/shared/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface AdminPaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage: number;
  onPageChange: (page: number) => void;
}

export function AdminPagination({
  currentPage,
  totalPages,
  totalItems,
  itemsPerPage,
  onPageChange,
}: AdminPaginationProps) {
  // Totais inválidos/zero não viram paginação inventada (NaN escapava do
  // `<= 1` e renderizava "Página 1 de NaN").
  if (
    !Number.isFinite(totalPages) ||
    !Number.isFinite(totalItems) ||
    !Number.isFinite(itemsPerPage) ||
    totalPages <= 1 ||
    totalItems <= 0 ||
    itemsPerPage <= 0
  ) {
    return null;
  }

  const safeTotalPages = Math.floor(totalPages);
  const safeTotalItems = Math.floor(totalItems);
  const safeItemsPerPage = Math.floor(itemsPerPage);
  if (safeTotalItems < 1 || safeItemsPerPage < 1) return null;
  // A lista pode encolher (filtro/ação no servidor) com a página atual além
  // do fim: clampa para a última página real em vez de mostrar faixa
  // impossível ("41 a 25") e deixar "Próxima" avançar para mais longe.
  const lastPageByItems = Math.max(
    1,
    Math.ceil(safeTotalItems / safeItemsPerPage),
  );
  const effectiveTotalPages = Math.min(safeTotalPages, lastPageByItems);
  if (effectiveTotalPages <= 1) return null;
  const effectivePage = Math.min(
    Math.max(1, Number.isFinite(currentPage) ? Math.floor(currentPage) : 1),
    effectiveTotalPages,
  );

  const startItem = (effectivePage - 1) * safeItemsPerPage + 1;
  const endItem = Math.min(effectivePage * safeItemsPerPage, safeTotalItems);

  return (
    <div className="flex items-center justify-between mt-4">
      <p className="text-sm text-muted-foreground">
        Mostrando {startItem} a {endItem} de {safeTotalItems} resultados
      </p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={effectivePage <= 1}
          onClick={() => onPageChange(effectivePage - 1)}
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          Anterior
        </Button>
        <span className="text-sm text-muted-foreground">
          Página {effectivePage} de {effectiveTotalPages}
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={effectivePage >= effectiveTotalPages}
          onClick={() => onPageChange(effectivePage + 1)}
        >
          Próxima
          <ChevronRight className="h-4 w-4 ml-1" />
        </Button>
      </div>
    </div>
  );
}
