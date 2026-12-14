import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  validateCreateEventInput,
  validateEventDateInterval,
  validateUpdateEventInput,
} from "@/core/community-events/eventValidation";
import type { CreateEventInput } from "@/core/community-events/types";

const START = "2026-09-07T12:00:00.000Z";
const END = "2026-09-07T15:00:00.000Z";

function createInput(overrides: Partial<CreateEventInput> = {}): CreateEventInput {
  return {
    title: "Feira do bairro",
    description: "Descricao",
    date: START,
    end_date: END,
    location: "Praca central",
    category: "comunitario",
    ...overrides,
  };
}

describe("eventValidation intervalo", () => {
  it("aceita término igual ou posterior ao início e evento sem término", () => {
    expect(validateEventDateInterval({ date: START, end_date: START }).valid).toBe(true);
    expect(validateEventDateInterval({ date: START, end_date: END }).valid).toBe(true);
    expect(validateEventDateInterval({ date: START, end_date: null }).valid).toBe(true);
  });

  it("recusa término anterior ao início", () => {
    const result = validateEventDateInterval({ date: END, end_date: START });
    expect(result).toMatchObject({
      valid: false,
      message: expect.stringContaining("posterior"),
    });
  });

  it("recusa datas inválidas em qualquer ponta", () => {
    expect(validateEventDateInterval({ date: "lixo" }).valid).toBe(false);
    expect(validateEventDateInterval({ date: START, end_date: "lixo" }).valid).toBe(false);
    expect(validateEventDateInterval({ date: START, event_date: "lixo" }).valid).toBe(false);
  });
});

describe("eventValidation criação", () => {
  it("aceita o evento íntegro e recusa obrigatórios vazios", () => {
    expect(validateCreateEventInput(createInput()).valid).toBe(true);
    expect(validateCreateEventInput(createInput({ title: "  " })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ date: "" })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ location: "" })).valid).toBe(false);
  });

  it("recusa preço negativo, gratuito com preço e capacidade/duração inválidas", () => {
    expect(validateCreateEventInput(createInput({ price: -1 })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ is_free: true, price: 10 })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ is_free: false, price: 10 })).valid).toBe(true);
    expect(validateCreateEventInput(createInput({ max_participants: 0 })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ max_participants: 2.5 })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ duration_minutes: 0 })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ latitude: 91 })).valid).toBe(false);
    expect(validateCreateEventInput(createInput({ longitude: -181 })).valid).toBe(false);
  });
});

describe("eventValidation update parcial", () => {
  it("funde o intervalo com o estado gravado", () => {
    // Só mexe no término: compara contra o início gravado.
    expect(
      validateUpdateEventInput({ end_date: "2026-09-07T11:00:00.000Z" }, { date: START, end_date: END }).valid,
    ).toBe(false);
    expect(
      validateUpdateEventInput({ end_date: "2026-09-07T16:00:00.000Z" }, { date: START, end_date: END }).valid,
    ).toBe(true);
    // Só mexe no início: compara contra o término gravado.
    expect(
      validateUpdateEventInput({ date: "2026-09-07T16:00:00.000Z" }, { date: START, end_date: END }).valid,
    ).toBe(false);
  });

  it("sem tocar no intervalo, não exige o estado gravado", () => {
    expect(validateUpdateEventInput({ title: "Novo titulo" }).valid).toBe(true);
    expect(validateUpdateEventInput({ title: " " }).valid).toBe(false);
    expect(validateUpdateEventInput({ date: "" }).valid).toBe(false);
    expect(validateUpdateEventInput({ price: -5 }).valid).toBe(false);
  });
});

describe("eventValidation trava serviço + banco", () => {
  const service = readFileSync(
    resolve(process.cwd(), "src/core/community-events/services/EventMutationService.ts"),
    "utf8",
  );
  const migration = readFileSync(
    resolve(
      process.cwd(),
      "supabase/migrations/20261212608000_events_date_interval_and_duration_checks.sql",
    ),
    "utf8",
  );

  it("EventMutationService valida criar e atualizar antes de gravar", () => {
    expect(service).toContain("validateCreateEventInput(input)");
    expect(service).toContain("validateUpdateEventInput(updates, current)");
  });

  it("banco tem as CHECKs de intervalo e duração como NOT VALID", () => {
    expect(migration).toContain("events_end_date_not_before_start");
    expect(migration).toContain("end_date >= date");
    expect(migration).toContain("events_duration_minutes_positive");
    expect(migration.match(/\) NOT VALID/g)?.length).toBe(2);
  });
});
