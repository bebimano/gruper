import { describe, expect, it } from "vitest";
import { parseTelemetry, telemetryConfigSchema } from "@/lib/telemetry";

describe("PLC telemetry input", () => {
  it("preserves D960, D962, D964 and D966 readings without inventing engineering scale", () => {
    expect(parseTelemetry({ topic: "gruper/maquina1/datos", payload: JSON.stringify({ redox: 720, entrada_venturi: 380, salida_venturi: 120, presion_psa: 640 }) }).values)
      .toEqual({ redox: 720, entrada_venturi: 380, salida_venturi: 120, presion_psa: 640 });
  });
  it("preserves the three independent level switch states", () => {
    expect(parseTelemetry({ topic: "gruper/maquina1/datos", payload: { d: { boya_max_rec: true, boya_min_rec: false, boya_max_final: 1 } } }).values)
      .toEqual({ boya_max_rec: true, boya_min_rec: false, boya_max_final: 1 });
  });
  it("does not fill missing readings with zero", () => {
    expect(parseTelemetry({ topic: "gruper/maquina1/datos", payload: { redox: 5 } }).values).toEqual({ redox: 5 });
  });
  it("rejects invalid and unrecognized readings", () => {
    expect(() => parseTelemetry({ topic: "gruper/maquina1/datos", payload: { redox: "invalid" } })).toThrow();
    expect(() => parseTelemetry({ topic: "gruper/maquina1/datos", payload: { value: 10 } })).toThrow();
  });
  it("requires an exact machine topic, not a wildcard", () => {
    expect(telemetryConfigSchema.safeParse({ machineId: "00000000-0000-4000-8000-000000000001", topic: "gruper/+/datos" }).success).toBe(false);
  });
});