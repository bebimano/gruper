import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { telemetryConfigSchema, telemetryPermissionSchema } from "./telemetry";

export const configureTelemetry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => telemetryConfigSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !admin) throw new Error("No autorizado");
    const { error } = await context.supabase.from("telemetry_sources").upsert({ machine_id: data.machineId, topic: data.topic, updated_at: new Date().toISOString() });
    if (error) throw new Error("No se pudo guardar el tema; comprueba que no esté asociado a otra máquina");
    const key = crypto.randomUUID() + crypto.randomUUID();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    const keyHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: keyError } = await supabaseAdmin.from("telemetry_ingest_keys").upsert({ machine_id: data.machineId, key_hash: keyHash });
    if (keyError) throw new Error("No se pudo generar la clave");
    return { key };
  });

export const setTelemetryPermission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => telemetryPermissionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !admin) throw new Error("No autorizado");
    const result = data.enabled
      ? await context.supabase.from("telemetry_access").upsert({ user_id: data.userId, machine_id: data.machineId })
      : await context.supabase.from("telemetry_access").delete().eq("user_id", data.userId).eq("machine_id", data.machineId);
    if (result.error) throw new Error("No se pudo actualizar el permiso");
    return { ok: true };
  });

export const listTelemetryMachines = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("list_telemetry_machines");
    if (error) throw new Error("No se pudieron cargar las máquinas");
    return data ?? [];
  });

export const getTelemetryReadings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ machineId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase.from("telemetry_readings")
      .select("id, received_at, values").eq("machine_id", data.machineId)
      .order("received_at", { ascending: false }).limit(200);
    if (error) throw new Error("No se pudieron cargar las lecturas");
    return rows ?? [];
  });
