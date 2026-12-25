import { describe, expect, it } from "vitest";

import {
  formatPostAge,
  getPostSubjects,
  getPostTypeTag,
  getSubjectInvite,
} from "../postPresentation";

describe("apresentação das publicações", () => {
  it("conta só os assuntos que existem no mural", () => {
    expect(
      getPostSubjects([
        { type: "pergunta" },
        { type: "favor" },
        { type: "favor" },
        { type: "discussao" },
        { type: null },
      ]),
    ).toEqual([
      { id: "favor", label: "Ajuda", count: 2 },
      { id: "pergunta", label: "Perguntas", count: 1 },
    ]);
    expect(getPostSubjects([{ type: "discussao" }])).toEqual([]);
  });

  it("não etiqueta conversa comum nem tipo desconhecido", () => {
    expect(getPostTypeTag("favor")).toBe("Ajuda");
    expect(getPostTypeTag("discussao")).toBeNull();
    expect(getPostTypeTag("inventado")).toBeNull();
  });

  it("todo assunto com etiqueta tem faixa e convite", () => {
    for (const id of [
      "favor",
      "pergunta",
      "alerta",
      "civic_report",
      "recomendacao",
      "enquete",
      "evento",
      "desapego",
      "achados",
    ]) {
      expect(getPostTypeTag(id), id).not.toBeNull();
      expect(getSubjectInvite(id), id).not.toBeNull();
    }
  });

  it("escreve o tempo do jeito que se fala", () => {
    const ago = (minutes: number) =>
      new Date(Date.now() - minutes * 60_000 - 1_000).toISOString();
    expect(formatPostAge(ago(18))).toBe("há 18 min");
    expect(formatPostAge(ago(130))).toBe("há 2 h");
    expect(formatPostAge(ago(0))).toBe("agora");
  });
});
