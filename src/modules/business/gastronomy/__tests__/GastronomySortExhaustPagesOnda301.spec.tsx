import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useExhaustPagesForSort } from "../pages/landing/hooks/useExhaustPagesForSort";
import type { BusinessSortKey } from "../hooks/useGastronomyBusinessSort";

interface Props {
  sortBy: BusinessSortKey;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
}

describe("vitrine gastronomia — ordenacao sobre o conjunto inteiro (onda 301A)", () => {
  it("relevancia (ordem do servidor) nao esgota paginas", () => {
    const fetchNextPage = vi.fn();
    renderHook(
      (props: Props) => useExhaustPagesForSort({ ...props, fetchNextPage }),
      {
        initialProps: {
          sortBy: "relevance",
          hasNextPage: true,
          isFetchingNextPage: false,
        } as Props,
      },
    );
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it("ordenacao no cliente busca as paginas seguintes ate esgotar, sem duplicar em voo", () => {
    const fetchNextPage = vi.fn();
    const { rerender } = renderHook(
      (props: Props) => useExhaustPagesForSort({ ...props, fetchNextPage }),
      {
        initialProps: {
          sortBy: "delivery_fee",
          hasNextPage: true,
          isFetchingNextPage: false,
        } as Props,
      },
    );
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    // Pagina em voo: nenhum disparo duplicado.
    rerender({
      sortBy: "delivery_fee",
      hasNextPage: true,
      isFetchingNextPage: true,
    });
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    // Pagina chegou e ainda ha mais: continua esgotando.
    rerender({
      sortBy: "delivery_fee",
      hasNextPage: true,
      isFetchingNextPage: false,
    });
    expect(fetchNextPage).toHaveBeenCalledTimes(2);

    // Conjunto completo: para.
    rerender({
      sortBy: "delivery_fee",
      hasNextPage: false,
      isFetchingNextPage: false,
    });
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it("erro ao buscar pagina seguinte nao entra em loop de retry", async () => {
    const fetchNextPage = vi
      .fn()
      .mockResolvedValue({ isFetchNextPageError: true });
    const { rerender } = renderHook(
      (props: Props) => useExhaustPagesForSort({ ...props, fetchNextPage }),
      {
        initialProps: {
          sortBy: "nearest",
          hasNextPage: true,
          isFetchingNextPage: false,
        } as Props,
      },
    );
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    await act(async () => {});
    rerender({
      sortBy: "nearest",
      hasNextPage: true,
      isFetchingNextPage: false,
    });
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});
