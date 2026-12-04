import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const url = process.env["SUPABASE_URL"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const publicKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const token = process.env["TELEMETRY_TEST_TOKEN"];
const userId = process.env["TELEMETRY_TEST_USER_ID"];
const enabled = !!url && !!serviceKey && !!publicKey && !!token && !!userId;

describe.skipIf(!enabled)("telemetry database permissions", () => {
  it("denies by default, grants only one assigned machine, and revokes access independently from VNC", async () => {
    if (!url || !serviceKey || !publicKey || !token || !userId) throw new Error("Missing test connection");
    const admin = createClient<Database>(url, serviceKey, { auth: { storageKey: "telemetry-admin-test", persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (serviceKey.startsWith("sb_") && headers.get("Authorization") === `Bearer ${serviceKey}`) headers.delete("Authorization");
      headers.set("apikey", serviceKey);
      return fetch(input, { ...init, headers });
    } } });
    const client = createClient<Database>(url, publicKey, { auth: { storageKey: "telemetry-client-test", persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
    const machineId = crypto.randomUUID();
    const otherId = crypto.randomUUID();
    const read = async (id: string) => {
      const result = await client.from("telemetry_readings").select("id").eq("machine_id", id);
      expect(result.error).toBeNull();
      return result.data ?? [];
    };
    try {
      expect((await admin.from("profiles").upsert({ id: userId, username: "telemetry-test" })).error).toBeNull();
      expect((await admin.from("user_roles").delete().eq("user_id", userId)).error).toBeNull();
      for (const id of [machineId, otherId]) {
        expect((await admin.from("machines").insert({ id, name: "Telemetry permission test", url: "https://example.com" })).error).toBeNull();
        expect((await admin.from("telemetry_sources").insert({ machine_id: id, topic: `gruper/${id}/datos` })).error).toBeNull();
        expect((await admin.from("telemetry_readings").insert({ machine_id: id, values: { redox: 720 } })).error).toBeNull();
        expect((await admin.from("telemetry_ingest_keys").insert({ machine_id: id, key_hash: `test-${id}` })).error).toBeNull();
      }
      expect(await read(machineId)).toHaveLength(0);
      expect((await client.rpc("list_telemetry_machines")).data?.some((m) => m.machine_id === machineId)).toBe(false);
      // A client cannot grant themselves access.
      expect((await client.from("telemetry_access").insert({ user_id: userId, machine_id: machineId })).error).not.toBeNull();
      expect((await admin.from("telemetry_access").insert({ user_id: userId, machine_id: machineId })).error).toBeNull();
      expect(await read(machineId)).toHaveLength(1);
      expect(await read(otherId)).toHaveLength(0);
      expect((await client.rpc("list_telemetry_machines")).data?.some((m) => m.machine_id === machineId)).toBe(true);
      expect((await client.from("machines").select("url").eq("id", machineId)).data).toHaveLength(0);
      const hiddenKeys = await client.from("telemetry_ingest_keys").select("machine_id").eq("machine_id", machineId);
      expect(hiddenKeys.error !== null || hiddenKeys.data?.length === 0).toBe(true);
      expect((await admin.from("telemetry_access").delete().eq("user_id", userId).eq("machine_id", machineId)).error).toBeNull();
      expect((await admin.from("machine_access").insert({ user_id: userId, machine_id: machineId })).error).toBeNull();
      expect(await read(machineId)).toHaveLength(0);
      expect((await client.from("machines").select("url").eq("id", machineId)).data).toHaveLength(1);
      expect((await admin.from("user_roles").insert({ user_id: userId, role: "admin" })).error).toBeNull();
      expect(await read(machineId)).toHaveLength(1);
      expect(await read(otherId)).toHaveLength(1);
    } finally {
      await admin.from("machines").delete().in("id", [machineId, otherId]);
      await admin.from("user_roles").delete().eq("user_id", userId).eq("role", "admin");
    }
  }, 30000);
});
