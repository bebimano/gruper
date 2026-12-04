import { z } from "zod";

export const telemetryConfigSchema = z.object({
  machineId: z.string().uuid(),
  topic: z.string().trim().min(1).max(200).regex(/^gruper\/[a-zA-Z0-9_-]+\/datos$/, "Usa gruper/nombre-maquina/datos"),
});
export const telemetryPermissionSchema = z.object({ machineId: z.string().uuid(), userId: z.string().uuid(), enabled: z.boolean() });
export const telemetryEnvelopeSchema = z.object({ topic: z.string().min(1).max(200), payload: z.union([z.string().max(16000), z.record(z.unknown())]) });
export const telemetryFields = [
  { key: "redox", label: "Redox · D960" },
  { key: "entrada_venturi", label: "Entrada Venturi · D962" },
  { key: "salida_venturi", label: "Salida Venturi · D964" },
  { key: "presion_psa", label: "Presión PSA · D966" },
  { key: "boya_max_rec", label: "Boya máxima recirculación" },
  { key: "boya_min_rec", label: "Boya mínima recirculación" },
  { key: "boya_max_final", label: "Boya máxima depósito final" },
];
export function parseTelemetry(input: unknown) {
  const envelope = telemetryEnvelopeSchema.parse(input);
  const payload: unknown = typeof envelope.payload === "string" ? JSON.parse(envelope.payload) : envelope.payload;
  const object = z.record(z.unknown()).parse(payload);
  const data = z.record(z.unknown()).parse(object["d"] ?? object);
  const values: Record<string, number | boolean> = {};
  for (const { key } of telemetryFields) {
    const value = data[key];
    if (value !== undefined) values[key] = z.union([z.number().finite(), z.boolean()]).parse(value);
  }
  if (!Object.keys(values).length) throw new Error("Sin lecturas reconocidas");
  return { topic: envelope.topic, values };
}
