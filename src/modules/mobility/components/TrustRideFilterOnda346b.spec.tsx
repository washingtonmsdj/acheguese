import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TrustRideFilter, type TrustPreference } from "./TrustRideFilter";

/**
 * Onda 346B — a preferência de confiança do passageiro só é registrada
 * como texto na observação da corrida (CreateRideModal); nenhum filtro
 * de dispatch a impõe. A UI não pode prometer "apenas verificados" /
 * "só vizinhos" como garantia.
 */
describe("TrustRideFilter (onda 346B)", () => {
  it("não promete filtro que o sistema não impõe", () => {
    render(<TrustRideFilter value="qualquer" onChange={vi.fn()} />);

    expect(screen.queryByText(/apenas verificados/i)).toBeNull();
    expect(screen.queryByText(/só vizinhos/i)).toBeNull();
    expect(screen.getByText(/prefiro motorista verificado/i)).toBeTruthy();
    expect(screen.getByText(/prefiro vizinho do bairro/i)).toBeTruthy();
    // Declara o efeito real: preferência anotada, sem restringir aceites.
    expect(screen.getByText(/não restringe quem pode aceitar/i)).toBeTruthy();
  });

  it("seleção é exposta como radio marcado, uma por vez", () => {
    render(<TrustRideFilter value="verificado" onChange={vi.fn()} />);

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    const checked = radios.filter(
      (r) => r.getAttribute("aria-checked") === "true",
    );
    expect(checked).toHaveLength(1);
    expect(checked[0].textContent).toMatch(/prefiro motorista verificado/i);
  });

  it("clicar emite exatamente a preferência da opção", () => {
    const onChange = vi.fn();
    render(<TrustRideFilter value="qualquer" onChange={onChange} />);

    fireEvent.click(screen.getByRole("radio", { name: /vizinho/i }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("vizinho");
  });

  it("valor fora do contrato não marca opção nem some em silêncio", () => {
    render(
      <TrustRideFilter
        value={"motorista-x" as TrustPreference}
        onChange={vi.fn()}
      />,
    );

    const checked = screen
      .getAllByRole("radio")
      .filter((r) => r.getAttribute("aria-checked") === "true");
    expect(checked).toHaveLength(0);
    expect(screen.getByRole("alert").textContent).toMatch(
      /preferência não reconhecida/i,
    );
  });

  it("valor só-espaços também é desconhecido, não 'qualquer'", () => {
    render(
      <TrustRideFilter value={"   " as TrustPreference} onChange={vi.fn()} />,
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    const checked = screen
      .getAllByRole("radio")
      .filter((r) => r.getAttribute("aria-checked") === "true");
    expect(checked).toHaveLength(0);
  });
});
