import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const headerReads = vi.hoisted(() => ({
  pending: [] as Array<() => void>,
}));

vi.mock("@/core/public-identity", () => ({
  PublicIdentityService: { normalize: () => "motorista" },
}));

vi.mock("@/core/mobility/utils/driverDocuments", () => ({
  DRIVER_DOCUMENT_LABELS: { cnh: "Foto da CNH", crlv: "Foto do CRLV" },
  driverDocumentSizeOutOfRange: () => false,
  readDriverDocumentHeader: () =>
    new Promise<Uint8Array>((resolve) => {
      headerReads.pending.push(() => resolve(new Uint8Array([0xff, 0xd8])));
    }),
  validateDriverDocumentFile: ({ declaredType }: { declaredType: string }) =>
    declaredType === "image/jpeg"
      ? { ok: true, format: "jpeg" }
      : { ok: false, error: "Formato de documento invalido." },
}));

import { DriverRegistrationForm } from "./DriverRegistrationForm";

async function flushHeaderReads() {
  const pending = headerReads.pending.splice(0);
  await act(async () => {
    pending.forEach((resolve) => resolve());
  });
}

function selectDocument(label: string, file: File) {
  fireEvent.change(screen.getByLabelText(label), {
    target: { files: [file] },
  });
}

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });

describe("DriverRegistrationForm (onda 340B mobilidade2)", () => {
  it("defaults tardios semeiam campo intocado sem apagar o digitado", () => {
    const { container, rerender } = render(
      <DriverRegistrationForm defaultValues={{}} onSubmit={vi.fn()} />,
    );
    fireEvent.change(screen.getByPlaceholderText("Seu nome completo"), {
      target: { value: "Nome Digitado" },
    });
    fireEvent.change(screen.getByPlaceholderText("12345678900"), {
      target: { value: "12345678900" },
    });
    fireEvent.change(screen.getByPlaceholderText("ABC1D23"), {
      target: { value: "ABC1D23" },
    });

    // Perfil da sessao carrega depois + troca para motoboy.
    rerender(
      <DriverRegistrationForm
        defaultValues={{
          name: "Nome do Perfil",
          state: "BA",
          vehicleType: "motorcycle",
        }}
        service="entrega"
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByDisplayValue("Nome Digitado")).toBeTruthy();
    expect(screen.getByDisplayValue("12345678900")).toBeTruthy();
    expect(screen.getByDisplayValue("ABC1D23")).toBeTruthy();
    const selects = container.querySelectorAll("select");
    expect(selects[0].value).toBe("A"); // categoria semeada p/ moto
    expect(selects[1].value).toBe("BA"); // UF semeada
    expect(selects[2].value).toBe("motorcycle");
  });

  it("defaults sem edicao previa semeiam nome, UF e tipo", () => {
    const { container, rerender } = render(
      <DriverRegistrationForm defaultValues={{}} onSubmit={vi.fn()} />,
    );
    rerender(
      <DriverRegistrationForm
        defaultValues={{ name: "Maria", state: "SP", vehicleType: "car" }}
        onSubmit={vi.fn()}
      />,
    );
    expect(screen.getByDisplayValue("Maria")).toBeTruthy();
    const selects = container.querySelectorAll("select");
    expect(selects[1].value).toBe("SP");
    expect(selects[2].value).toBe("car");
  });

  it("validacao antiga de documento nao ressuscita erro nem apaga a selecao nova", async () => {
    render(<DriverRegistrationForm onSubmit={vi.fn()} />);
    // Primeira selecao invalida (leitura lenta), substituida pela valida.
    selectDocument(
      "Foto da CNH",
      new File(["x"], "cnh.gif", { type: "image/gif" }),
    );
    selectDocument("Foto da CNH", jpeg("cnh-nova.jpg"));
    // Resolve a leitura nova primeiro, depois a antiga.
    const [stale, fresh] = headerReads.pending.splice(0);
    await act(async () => fresh());
    expect(screen.getByText("cnh-nova.jpg")).toBeTruthy();
    await act(async () => stale());
    expect(screen.getByText("cnh-nova.jpg")).toBeTruthy();
    expect(screen.queryByText("Formato de documento invalido.")).toBeNull();
  });

  it("duplo submit nao duplica o cadastro e retry apos concluir e permitido", async () => {
    let release: (() => void) | undefined;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const { container } = render(<DriverRegistrationForm onSubmit={onSubmit} />);
    selectDocument("Foto da CNH", jpeg("cnh.jpg"));
    selectDocument("Foto do CRLV", jpeg("crlv.jpg"));
    await flushHeaderReads();

    const form = container.querySelector("form");
    if (!form) throw new Error("form nao renderizado");
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByRole("button", { name: "Enviar Cadastro" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    await act(async () => release?.());
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(2);
    await act(async () => release?.());
  });
});
