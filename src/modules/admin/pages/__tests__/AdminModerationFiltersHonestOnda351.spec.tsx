import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminCommunityAlertsFilters } from "../community-alerts/AdminCommunityAlertsFilters";
import { AdminCommunityIssuesFilters } from "../community-issues/AdminCommunityIssuesFilters";
import {
  ALERT_STATUS_FILTER_OPTIONS,
  hasActiveModerationFilters,
  resolveModerationFilterValue,
} from "../moderationFilters.model";

describe("moderationFilters.model (onda 351A)", () => {
  it("resolve só sentinela ou valor do contrato; fora do contrato não emite filtro", () => {
    expect(resolveModerationFilterValue("all", ["aberto", "resolvido"])).toBe("");
    expect(resolveModerationFilterValue("aberto", ["aberto", "resolvido"])).toBe("aberto");
    expect(resolveModerationFilterValue("arquivado", ["aberto", "resolvido"])).toBeNull();
    expect(resolveModerationFilterValue("", ["aberto"])).toBeNull();
    expect(resolveModerationFilterValue(" aberto ", ["aberto"])).toBeNull();
  });

  it("busca só com espaços não é filtro ativo (serviço sanitiza para sem filtro)", () => {
    expect(hasActiveModerationFilters("   ", ["", "", ""])).toBe(false);
    expect(hasActiveModerationFilters("", ["", "", ""])).toBe(false);
    expect(hasActiveModerationFilters(" buraco ", ["", "", ""])).toBe(true);
    expect(hasActiveModerationFilters("", ["aberto", "", ""])).toBe(true);
  });

  it("opções de status de alerta cobrem exatamente o domínio", () => {
    expect(ALERT_STATUS_FILTER_OPTIONS.map((option) => option.value)).toEqual([
      "ativo",
      "encerrado",
      "expirado",
      "removido",
    ]);
    expect(ALERT_STATUS_FILTER_OPTIONS.every((option) => option.label.trim())).toBe(true);
  });
});

describe("AdminCommunityIssuesFilters (onda 351A)", () => {
  it("filtro ativo oferece limpar tudo de uma vez pelos handlers existentes", () => {
    const onSearchChange = vi.fn();
    const onStatusFilterChange = vi.fn();
    const onCategoryFilterChange = vi.fn();
    const onPriorityFilterChange = vi.fn();
    render(
      <AdminCommunityIssuesFilters
        search="buraco"
        statusFilter="aberto"
        categoryFilter=""
        priorityFilter="alta"
        onSearchChange={onSearchChange}
        onStatusFilterChange={onStatusFilterChange}
        onCategoryFilterChange={onCategoryFilterChange}
        onPriorityFilterChange={onPriorityFilterChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /limpar filtros/i }));

    expect(onSearchChange).toHaveBeenCalledWith("");
    expect(onStatusFilterChange).toHaveBeenCalledWith("");
    expect(onCategoryFilterChange).toHaveBeenCalledWith("");
    expect(onPriorityFilterChange).toHaveBeenCalledWith("");
  });

  it("sem filtro (busca só espaços) não oferece limpar e controles têm nome acessível", () => {
    render(
      <AdminCommunityIssuesFilters
        search="   "
        statusFilter=""
        categoryFilter=""
        priorityFilter=""
        onSearchChange={vi.fn()}
        onStatusFilterChange={vi.fn()}
        onCategoryFilterChange={vi.fn()}
        onPriorityFilterChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /limpar filtros/i })).toBeNull();
    expect(screen.getByLabelText(/buscar issues/i)).toBeTruthy();
    expect(screen.getByLabelText(/filtrar por status/i)).toBeTruthy();
    expect(screen.getByLabelText(/filtrar por categoria/i)).toBeTruthy();
    expect(screen.getByLabelText(/filtrar por prioridade/i)).toBeTruthy();
  });
});

describe("AdminCommunityAlertsFilters (onda 351A)", () => {
  it("filtro ativo oferece limpar tudo de uma vez pelos handlers existentes", () => {
    const onSearchChange = vi.fn();
    const onStatusFilterChange = vi.fn();
    const onCategoryFilterChange = vi.fn();
    render(
      <AdminCommunityAlertsFilters
        search=""
        statusFilter="ativo"
        categoryFilter=""
        onSearchChange={onSearchChange}
        onStatusFilterChange={onStatusFilterChange}
        onCategoryFilterChange={onCategoryFilterChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /limpar filtros/i }));

    expect(onSearchChange).toHaveBeenCalledWith("");
    expect(onStatusFilterChange).toHaveBeenCalledWith("");
    expect(onCategoryFilterChange).toHaveBeenCalledWith("");
    expect(screen.getByLabelText(/buscar alertas/i)).toBeTruthy();
    expect(screen.getByLabelText(/filtrar por status/i)).toBeTruthy();
    expect(screen.getByLabelText(/filtrar por categoria/i)).toBeTruthy();
  });
});
