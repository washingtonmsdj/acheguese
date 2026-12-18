import { describe, expect, it } from "vitest";
import {
  formatCommaSeparatedList,
  formatCoordinateInput,
  parseCommaSeparatedList,
  parseCoordinateInput,
} from "../businessEditInput";

describe("comma-separated list input (especialidades/facilidades)", () => {
  it("parses items trimming spaces and dropping empty segments", () => {
    expect(parseCommaSeparatedList("pizza, sushi ,, delivery ")).toEqual([
      "pizza",
      "sushi",
      "delivery",
    ]);
    expect(parseCommaSeparatedList("")).toEqual([]);
    expect(parseCommaSeparatedList(" , ,")).toEqual([]);
  });

  it("a trailing comma while typing does not change the parsed value (no false dirty)", () => {
    const baseline = ["pizza"];
    expect(parseCommaSeparatedList("pizza,")).toEqual(baseline);
    expect(parseCommaSeparatedList("pizza, ")).toEqual(baseline);
    expect(parseCommaSeparatedList(" pizza ")).toEqual(baseline);
  });

  it("adding or removing an item changes the parsed value (real dirty)", () => {
    expect(parseCommaSeparatedList("pizza, sushi")).not.toEqual(["pizza"]);
    expect(parseCommaSeparatedList("")).not.toEqual(["pizza"]);
  });

  it("round-trips the hydrated baseline", () => {
    expect(formatCommaSeparatedList(["pizza", "sushi"])).toBe("pizza, sushi");
    expect(formatCommaSeparatedList(undefined)).toBe("");
    expect(parseCommaSeparatedList(formatCommaSeparatedList(["a", "b"]))).toEqual(["a", "b"]);
  });
});

describe("coordinate input (latitude/longitude)", () => {
  it("accepts comma and dot decimal separators as the same value", () => {
    expect(parseCoordinateInput("-12,9714")).toBe(-12.9714);
    expect(parseCoordinateInput("-12.9714")).toBe(-12.9714);
    expect(parseCoordinateInput(" -38,5014 ")).toBe(-38.5014);
  });

  it("keeps a trailing separator while typing instead of losing the edit", () => {
    expect(parseCoordinateInput("-12,")).toBe(-12);
    expect(parseCoordinateInput("-12.")).toBe(-12);
    expect(parseCoordinateInput(",5")).toBe(0.5);
  });

  it("empty text clears the coordinate; incomplete/invalid text is NaN, never a silent old value", () => {
    expect(parseCoordinateInput("")).toBeUndefined();
    expect(parseCoordinateInput("  ")).toBeUndefined();
    expect(parseCoordinateInput("-")).toBeNaN();
    expect(parseCoordinateInput("abc")).toBeNaN();
    expect(parseCoordinateInput("1,2,3")).toBeNaN();
    expect(parseCoordinateInput("-12,97,14")).toBeNaN();
  });

  it("retyping the stored coordinate with the other separator is not a change", () => {
    const baseline = -12.9714;
    expect(formatCoordinateInput(baseline)).toBe("-12,9714");
    expect(parseCoordinateInput(formatCoordinateInput(baseline))).toBe(baseline);
    expect(parseCoordinateInput("-12.9714")).toBe(baseline);
    expect(formatCoordinateInput(undefined)).toBe("");
    expect(formatCoordinateInput(-38)).toBe("-38");
  });
});

import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";

describe("dirty detection against the hydrated baseline", () => {
  it("normalization-only edits stay pristine; real edits dirty; reverting cleans", () => {
    const { result } = renderHook(() =>
      useForm<{ especialidades: string[]; latitude: number | undefined }>({
        defaultValues: { especialidades: ["pizza"], latitude: -12.9714 },
      }),
    );
    const set = (field: "especialidades" | "latitude", value: string[] | number | undefined) =>
      act(() => result.current.setValue(field, value, { shouldDirty: true }));

    // Trailing comma / dot instead of comma: parsed value unchanged.
    set("especialidades", parseCommaSeparatedList("pizza, "));
    set("latitude", parseCoordinateInput("-12.9714"));
    expect(result.current.formState.isDirty).toBe(false);

    // Real edits.
    set("especialidades", parseCommaSeparatedList("pizza, sushi"));
    expect(result.current.formState.isDirty).toBe(true);
    set("especialidades", parseCommaSeparatedList("pizza"));
    expect(result.current.formState.isDirty).toBe(false);

    set("latitude", parseCoordinateInput("-12,98"));
    expect(result.current.formState.isDirty).toBe(true);
    set("latitude", parseCoordinateInput("-12,9714"));
    expect(result.current.formState.isDirty).toBe(false);
  });
});
