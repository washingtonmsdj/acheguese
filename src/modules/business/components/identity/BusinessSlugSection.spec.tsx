import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { vi } from "vitest";
import { BusinessSlugSection } from "@/modules/business/components/identity/BusinessSlugSection";

describe("BusinessSlugSection", () => {
  it("mostra o endereço da página, sem anunciar link pago", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <BusinessSlugSection
          slug="padaria-x"
          onSlugChange={vi.fn()}
          businessName="Padaria X"
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/\/…\/empresas\/padaria-x/)).toBeInTheDocument();
    expect(screen.queryByText(/\/p\/padaria-x/)).not.toBeInTheDocument();
  });
});
