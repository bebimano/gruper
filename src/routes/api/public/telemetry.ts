import { createFileRoute } from "@tanstack/react-router";
import { parseTelemetry } from "@/lib/telemetry";

export const Route = createFileRoute("/api/public/telemetry")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = request.headers.get("x-telemetry-key");
        if (!key || key.length > 200) return Response.json({ error: "Unauthorized" }, { status: 401 });
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
        const keyHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: credential, error: credentialError } = await supabaseAdmin.from("telemetry_ingest_keys").select("machine_id").eq("key_hash", keyHash).maybeSingle();
        if (credentialError) return Response.json({ error: "Unavailable" }, { status: 503 });
        if (!credential) return Response.json({ error: "Unauthorized" }, { status: 401 });
        // Bound streamed requests too; do not rely only on Content-Length.
        const reader = request.body?.getReader();
        if (!reader) return Response.json({ error: "Invalid body" }, { status: 400 });
        const chunks: Uint8Array[] = [];
        let length = 0;
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          length += result.value.byteLength;
          if (length > 32768) { await reader.cancel(); return Response.json({ error: "Too large" }, { status: 413 }); }
          chunks.push(result.value);
        }
        const bytes = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        let message;
        try { message = parseTelemetry(JSON.parse(new TextDecoder().decode(bytes))); }
        catch { return Response.json({ error: "Invalid readings" }, { status: 400 }); }
        const { data: source, error: sourceError } = await supabaseAdmin.from("telemetry_sources").select("topic").eq("machine_id", credential.machine_id).maybeSingle();
        if (sourceError) return Response.json({ error: "Unavailable" }, { status: 503 });
        if (!source || source.topic !== message.topic) return Response.json({ error: "Topic forbidden" }, { status: 403 });
        const { error } = await supabaseAdmin.from("telemetry_readings").insert({ machine_id: credential.machine_id, values: message.values });
        if (error) return Response.json({ error: "Unavailable" }, { status: 503 });
        return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
