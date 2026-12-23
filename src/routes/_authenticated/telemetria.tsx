import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, ArrowLeft, RefreshCw } from "lucide-react";
import { getTelemetryReadings, listTelemetryMachines } from "@/lib/telemetry.functions";
import { telemetryFields } from "@/lib/telemetry";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/useRole";
import logo from "@/assets/gruper-logo.png.asset.json";

export const telemetryMachinesOptions = () => queryOptions({ queryKey: ["telemetry-machines"], queryFn: () => listTelemetryMachines(), staleTime: 0 });
export const Route = createFileRoute("/_authenticated/telemetria")({
  validateSearch: (search: Record<string, unknown>): { machine?: string } => typeof search["machine"] === "string" && /^[0-9a-f-]{36}$/i.test(search["machine"]) ? { machine: search["machine"] } : {},
  loader: ({ context }) => context.queryClient.ensureQueryData(telemetryMachinesOptions()),
  head: () => ({ meta: [
    { title: "Datos de máquinas — Gruper Remote" },
    { name: "description", content: "Lecturas privadas de Redox, presiones y boyas de tus máquinas autorizadas." },
    { property: "og:title", content: "Datos de máquinas — Gruper Remote" },
    { property: "og:description", content: "Consulta las lecturas de las máquinas que tienes asignadas." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Telemetry,
});
function Telemetry() {
  const me = useMe();
  // Poll permission list as well as readings so revoked access is removed from an open screen.
  const machines = useSuspenseQuery({ ...telemetryMachinesOptions(), refetchInterval: 15000 });
  const { machine } = Route.useSearch();
  const selected = machines.data.find((m) => m.machine_id === machine) ?? machines.data[0];
  const getReadings = useServerFn(getTelemetryReadings);
  const readings = useQuery({ queryKey: ["telemetry-readings", selected?.machine_id], enabled: !!selected,
    queryFn: () => selected ? getReadings({ data: { machineId: selected.machine_id } }) : Promise.resolve([]),
    staleTime: 0, refetchInterval: 15000,
  });
  const latest = readings.data?.[0];
  const values = latest?.values;
  const data = values && typeof values === "object" && !Array.isArray(values) ? values : {};
  return <main className="min-h-screen w-full bg-hero px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-12 max-w-[1600px] mx-auto safe-top safe-bottom">
    <header className="flex items-center justify-between gap-3 mb-7">
      <Button asChild variant="ghost" size="icon" aria-label="Volver a máquinas"><Link to="/maquinas"><ArrowLeft /></Link></Button>
      <img src={logo.url} alt="Gruper" className="h-9 sm:h-10 w-auto lg:hidden" />
      <Button variant="outline" size="icon" aria-label="Actualizar lecturas" disabled={readings.isFetching} onClick={() => { void machines.refetch(); void readings.refetch(); }}><RefreshCw className={readings.isFetching ? "animate-spin" : ""} /></Button>
    </header>
    <h1 className="text-2xl font-semibold flex items-center gap-3"><Activity className="text-primary" />Datos de máquinas</h1>
    {!machines.data.length ? <div className="py-12 space-y-3"><p className="text-muted-foreground">No tienes datos de máquinas asignados.</p>{me.data?.isAdmin && <Button asChild variant="outline"><Link to="/admin" search={{ tab: "machines" }}>Configurar máquinas</Link></Button>}</div> : <>
      <nav aria-label="Máquinas con datos" className="flex flex-wrap gap-2 mt-5 mb-8">{machines.data.map((m) => <Button asChild key={m.machine_id} variant={selected?.machine_id === m.machine_id ? "default" : "outline"}><Link to="/telemetria" search={{ machine: m.machine_id }}>{m.name}</Link></Button>)}</nav>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-4 mb-5"><h2 className="text-lg font-semibold">{selected?.name}</h2><p className="text-xs text-muted-foreground">{latest ? `Recibido: ${new Date(latest.received_at).toLocaleString("es-ES")}` : "Sin lecturas recibidas"}</p></div>
      {readings.isError ? <p role="alert" className="text-destructive">No se pudieron obtener las lecturas.</p> : readings.isLoading ? <p className="text-muted-foreground">Cargando lecturas…</p> : !latest ? <p className="text-muted-foreground">Aún no se han recibido datos de esta máquina.</p> : <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">{telemetryFields.map(({ key, label }) => {
          const value = data[key];
          const bit = key.startsWith("boya_");
          return <div key={key} className="border border-border rounded-lg p-5 bg-card"><p className="text-sm text-muted-foreground mb-3">{label}</p><p className={`text-2xl font-semibold ${bit && (value === true || value === 1) ? "text-success" : "text-foreground"}`}>{value === undefined || value === null ? "—" : bit ? value === true || value === 1 ? "Activa" : "Inactiva" : String(value)}</p></div>;
        })}</div>
        <p className="text-xs text-muted-foreground mt-4">Valores del PLC sin conversión de escala. Las boyas indican estados, no porcentaje de llenado.</p>
      </>}
    </>}
  </main>;
}
