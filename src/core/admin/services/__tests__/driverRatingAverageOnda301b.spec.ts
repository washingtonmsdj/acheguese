import { describe, expect, it } from "vitest";

import { getAverageDriverRating } from "../driverRatingAverage";

describe("getAverageDriverRating (onda 301B mobilidade-2)", () => {
  it("média só sobre motoristas avaliados: sem avaliação não rebaixa nem vira 0", () => {
    expect(
      getAverageDriverRating([
        { rating: 5 },
        { rating: 4 },
        { rating: null },
        { rating: 0 },
        { rating: undefined },
      ]),
    ).toBe(4.5);
  });

  it("sem nenhum avaliado devolve null, nunca nota 0 fingida", () => {
    expect(getAverageDriverRating([])).toBeNull();
    expect(
      getAverageDriverRating([{ rating: null }, { rating: 0 }]),
    ).toBeNull();
  });

  it("rating fora do domínio [0,5] ou malformado não entra na média", () => {
    expect(
      getAverageDriverRating([
        { rating: 99 },
        { rating: -1 },
        { rating: Number.NaN },
        { rating: "lixo" },
        { rating: "" },
        { rating: 3 },
      ]),
    ).toBe(3);
  });

  it("rating numérico em string (numeric do PostgREST) conta como avaliado", () => {
    expect(getAverageDriverRating([{ rating: "4.5" }, { rating: 3.5 }])).toBe(4);
  });

  it("todos avaliados: média comum preservada", () => {
    expect(
      getAverageDriverRating([{ rating: 5 }, { rating: 5 }, { rating: 2 }]),
    ).toBe(4);
  });
});
