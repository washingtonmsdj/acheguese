import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/ba/salvador" }),
}));
vi.mock("@/core/location/hooks/useLocations", () => ({
  useLocations: () => ({
    data: [
      {
        id: "city-sp",
        name: "São Paulo",
        type: "city",
        status: "active",
        geographic_path: "/br/sp/sao-paulo",
      },
      {
        id: "city-sjc",
        name: "São José dos Campos",
        type: "city",
        status: "active",
        geographic_path: "/br/sp/sao-jose-dos-campos",
      },
      {
        id: "city-ssa",
        name: "Salvador",
        type: "city",
        status: "active",
        geographic_path: "/br/ba/salvador",
      },
    ],
  }),
}));
vi.mock("@/core/location/hooks/usePublicBrowsingCity", () => ({
  usePublicBrowsingCity: () => ({
    active: { state: "ba", city: "salvador" },
    setSelectedCity: vi.fn(),
  }),
}));
vi.mock("@/core/city/hooks/useCityMetadataList", () => ({
  useCityMetadataList: () => ({ data: [] }),
}));
vi.mock("@/core/city/services/CityService", () => ({
  resolveFallbackCityStatus: () => "active",
}));
vi.mock("@/shared/components/ui/popover", () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/shared/components/ui/button", () => ({
  Button: (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props} />
  ),
}));
vi.mock("@/shared/components/ui/input", () => ({
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}));

import { PublicCitySelector } from "./PublicCitySelector";

function search(value: string) {
  render(<PublicCitySelector />);
  fireEvent.change(screen.getByPlaceholderText(/buscar cidade/i), {
    target: { value },
  });
}

describe("PublicCitySelector — busca acento/multi-termo (onda 321B)", () => {
  it("sem acento acha cidade acentuada", () => {
    search("sao paulo");
    expect(screen.getByText("São Paulo")).toBeInTheDocument();
    expect(screen.queryByText("São José dos Campos")).not.toBeInTheDocument();
  });

  it("multi-termo fora de ordem acha cidade composta", () => {
    search("campos jose");
    expect(screen.getByText("São José dos Campos")).toBeInTheDocument();
  });

  it("termo sem match não lista tudo", () => {
    search("xyzabc");
    expect(screen.queryByText("São Paulo")).not.toBeInTheDocument();
    expect(screen.queryByText("São José dos Campos")).not.toBeInTheDocument();
  });
});
