import { describe, expect, it } from "vitest";
import { normalizeReport } from "@/lib/work-report";

describe("Work report normalization", () => {
  it("provides an empty machine for reports without machine data", () => {
    expect(normalizeReport({}).maquinas).toEqual([
      { codigoMaquina: "", numSerie: "" },
    ]);
  });

  it("preserves legacy machine details when no machine list exists", () => {
    expect(normalizeReport({ codigoMaquina: "OS-01", numSerie: "12345" }).maquinas).toEqual([
      { codigoMaquina: "OS-01", numSerie: "12345" },
    ]);
  });
});