import { describe, expect, it } from "vitest";
import { getPageParts } from "./pageCompleteness";

const pending = (business: Parameters<typeof getPageParts>[0]) =>
  getPageParts(business, "empresa-1").filter((part) => !part.done).map((part) => part.id);

describe("getPageParts", () => {
  it("empresa recém-criada: tudo por fazer, contato primeiro", () => {
    expect(pending({})).toEqual(["contact", "hours", "address", "logo", "cover", "description"]);
  });

  it("espaço em branco não conta como preenchido", () => {
    expect(pending({ whatsapp: "  ", description: " ", business_address: " " })).toContain("contact");
    expect(pending({ description: " " })).toContain("description");
  });

  it("telefone sozinho já resolve o contato", () => {
    expect(pending({ phone: "(71) 3000-0000" })).not.toContain("contact");
  });

  it("cada tarefa leva à tela que a resolve", () => {
    const to = Object.fromEntries(getPageParts({}, "empresa-1").map((part) => [part.id, part.to]));
    expect(to.contact).toBe("/central/empresas/empresa-1/editar?etapa=2");
    expect(to.cover).toBe("/central/empresas/empresa-1/editar?etapa=3");
    expect(to.hours).toMatch(/horarios$/);
  });
});
