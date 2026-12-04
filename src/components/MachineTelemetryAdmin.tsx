import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { configureTelemetry, setTelemetryPermission } from "@/lib/telemetry.functions";
import { telemetryConfigSchema } from "@/lib/telemetry";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export default function MachineTelemetryAdmin({ machineId, clients }: { machineId: string; clients: { id: string; username: string }[] }) {
  const qc = useQueryClient();
  const configure = useServerFn(configureTelemetry);
  const permission = useServerFn(setTelemetryPermission);
  const [topic, setTopic] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingUser, setPendingUser] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["telemetry-config", machineId], queryFn: async () => {
    const [source, access] = await Promise.all([
      supabase.from("telemetry_sources").select("topic").eq("machine_id", machineId).maybeSingle(),
      supabase.from("telemetry_access").select("user_id").eq("machine_id", machineId).limit(500),
    ]);
    if (source.error || access.error) throw new Error("No se pudieron cargar los permisos de datos");
    return { source: source.data, users: access.data ?? [] };
  } });
  async function save() {
    const data = telemetryConfigSchema.safeParse({ machineId, topic: topic ?? q.data?.source?.topic ?? "" });
    if (!data.success) { toast.error("Escribe el tema exacto: gruper/nombre-maquina/datos"); return; }
    if (q.data?.source && !window.confirm("Se reemplazará la clave anterior. Tendrás que actualizarla en EMQX. ¿Continuar?")) return;
    setBusy(true);
    try {
      const result = await configure({ data: data.data });
      setKey(result.key);
      await qc.invalidateQueries({ queryKey: ["telemetry-config", machineId] });
      await qc.invalidateQueries({ queryKey: ["telemetry-machines"] });
      toast.success("Datos de máquina configurados");
    } catch (error) { toast.error(error instanceof Error ? error.message : "No se pudo guardar"); }
    finally { setBusy(false); }
  }
  async function toggle(userId: string, enabled: boolean) {
    setPendingUser(userId);
    try {
      await permission({ data: { machineId, userId, enabled } });
      await qc.invalidateQueries({ queryKey: ["telemetry-config", machineId] });
      await qc.invalidateQueries({ queryKey: ["telemetry-machines"] });
      await qc.invalidateQueries({ queryKey: ["telemetry-readings"] });
      toast.success(enabled ? "Acceso a datos concedido" : "Acceso a datos retirado");
    } catch (error) { toast.error(error instanceof Error ? error.message : "No se pudo actualizar"); }
    finally { setPendingUser(null); }
  }
  return <section className="border-t border-border pt-4 space-y-3">
    <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /><h3 className="text-sm font-semibold">Datos de la máquina</h3>
      {q.data?.source && <Button asChild size="sm" variant="ghost" className="ml-auto"><Link to="/telemetria" search={{ machine: machineId }}>Ver datos</Link></Button>}
    </div>
    {q.isLoading ? <p className="text-sm text-muted-foreground">Cargando permisos…</p> : q.isError ? <p className="text-sm text-destructive">No se pudieron cargar los permisos.</p> : <>
      <Label htmlFor={`topic-${machineId}`}>Tema MQTT</Label>
      <div className="flex flex-col sm:flex-row gap-2">
        <Input id={`topic-${machineId}`} placeholder="gruper/maquina1/datos" maxLength={200} value={topic ?? q.data?.source?.topic ?? ""} onChange={(e) => setTopic(e.target.value)} />
        <Button variant="outline" disabled={busy} onClick={save}><KeyRound />{busy ? "Guardando…" : q.data?.source ? "Guardar y renovar clave" : "Guardar y crear clave"}</Button>
      </div>
      {key && <div className="space-y-2 border-l-2 border-primary pl-3 text-sm">
        <p className="font-medium">Clave para EMQX · se muestra solo ahora</p>
        <p className="text-muted-foreground">Añade la cabecera <code>x-telemetry-key</code> con esta clave. Activa «TLS Verify» en EMQX.</p>
        <div className="flex gap-2"><Input type="password" value={key} readOnly aria-label="Clave de recepción" /><Button size="icon" variant="outline" aria-label="Copiar clave" onClick={async () => { try { await navigator.clipboard.writeText(key); toast.success("Clave copiada"); } catch { toast.error("No se pudo copiar"); } }}><Copy /></Button></div>
      </div>}
      {q.data?.source && <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Usuarios autorizados para ver datos · independiente de la pantalla remota</p>
        {!clients.length && <p className="text-sm text-muted-foreground">Sin usuarios disponibles</p>}
        {clients.map((client) => <div key={client.id} className="flex items-center justify-between gap-3 py-1">
          <Label htmlFor={`data-${machineId}-${client.id}`} className="min-w-0 break-words">{client.username}</Label>
          <Switch id={`data-${machineId}-${client.id}`} aria-label={`Datos de máquina para ${client.username}`} checked={q.data?.users.some((u) => u.user_id === client.id) ?? false} disabled={pendingUser !== null} onCheckedChange={(enabled) => toggle(client.id, enabled)} />
        </div>)}
      </div>}
    </>}
  </section>;
}
