import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listTelemetryMachines } from "@/lib/telemetry.functions";
import {
  Monitor,
  LogOut,
  Settings,
  ChevronRight,
  FileText,
  Wrench,
  AlertTriangle,
  Activity,
  ClipboardList,
  History,
  Gauge,
  CheckCircle2,
  Package,
  Play,
  Pause,
  Clock,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/useRole";
import { getMyPortalCriticalComponentsServer } from "@/lib/critical-components.functions";
import {
  computeCriticalStatus,
  formatHoursHMS,
  getItemMaterials,
  type CriticalComponentItem,
} from "@/lib/critical-components";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AboutLink } from "@/components/AboutLink";
import { ContactLink } from "@/components/ContactLink";
import { IndustrialHmiIcon } from "@/components/IndustrialHmiIcon";
import { GreetingWeatherCard } from "@/components/GreetingWeatherCard";
import { SettingsDropdown } from "@/components/SettingsDropdown";
import { MachineHistoryDialog } from "@/components/MachineHistoryDialog";
import { AppChangelogButton } from "@/components/AppChangelogButton";
import logo from "@/assets/gruper-logo.png.asset.json";

export const Route = createFileRoute("/_authenticated/maquinas")({
  head: () => ({
    meta: [
      { title: "Mis máquinas — Gruper Remote" },
      { name: "description", content: "Elige la máquina a la que quieres acceder." },
      { property: "og:title", content: "Mis máquinas — Gruper Remote" },
      { property: "og:description", content: "Elige la máquina a la que quieres acceder." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Machines,
});

function Machines() {
  const me = useMe();
  const [historyMachine, setHistoryMachine] = useState<{ id: string; name: string } | null>(null);
  const [showMachinesView, setShowMachinesView] = useState(false);
  const [selectedCritical, setSelectedCritical] = useState<CriticalComponentItem | null>(null);
  const [critTick, setCritTick] = useState<number>(() => Date.now());
  const listDataMachines = useServerFn(listTelemetryMachines);
  const fetchPortalCritical = useServerFn(getMyPortalCriticalComponentsServer);
  const portalCritical = useQuery({
    queryKey: ["my-portal-critical-components", me.data?.id],
    enabled: !!me.data?.id,
    staleTime: 60_000,
    queryFn: () => fetchPortalCritical().catch(() => []),
  });

  const hasRunningCriticalTimer = (portalCritical.data ?? []).some((x) => x.timerRunning);
  useEffect(() => {
    if (!hasRunningCriticalTimer) return;
    setCritTick(Date.now());
    const id = window.setInterval(() => setCritTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasRunningCriticalTimer]);
  const dataMachines = useQuery({ queryKey: ["telemetry-machines"], enabled: !!me.data,
    queryFn: () => listDataMachines(), staleTime: 60_000, refetchInterval: 60_000 });
  const machines = useQuery({
    queryKey: ["machines", me.data?.id],
    enabled: !!me.data,
    queryFn: async () => {
      // Admin sees all; clients only their assigned ones (enforced by database rules).
      const { data, error } = await supabase
        .from("machines")
        .select("id, name, description")
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  async function logout() {
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  const machinesList = machines.data ?? [];
  const machinesCount = machinesList.length;

  return (
    <main className="min-h-screen bg-hero px-4 sm:px-6 md:px-8 safe-top safe-bottom flex flex-col max-w-5xl w-full mx-auto pb-10">
      {/* Cabecera con logo y acciones grandes */}
      <header className="flex items-center justify-between py-3">
        <img src={logo.url} alt="Gruper" width={1076} height={343} className="h-9 sm:h-11 w-auto" />
        <div className="flex items-center gap-2 sm:gap-2.5">
          <AppChangelogButton />
          <SettingsDropdown />
          <Button
            variant="outline"
            onClick={logout}
            aria-label="Cerrar sesión"
            className="rounded-xl border border-border/80 bg-card h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm font-semibold shadow-2xs hover:border-destructive/40 hover:text-destructive hover:bg-destructive/10 active:scale-95 transition-all text-muted-foreground cursor-pointer gap-2"
          >
            <LogOut className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            <span>Salir</span>
          </Button>
        </div>
      </header>

      {/* Saludo dinámico con temperatura, hora y humedad centrado en la esquina */}
      <div className="mt-4 sm:mt-6">
        <GreetingWeatherCard
          userName={me.data?.username}
          subtitle={
            machinesCount === 0 && !machines.isLoading
              ? "Actualmente no tienes máquinas con pantalla remota asignadas a tu cuenta."
              : machinesCount === 1
              ? "Tienes 1 máquina disponible para acceso y control remoto en tiempo real."
              : machinesCount > 1
              ? `Tienes ${machinesCount} máquinas disponibles para acceso y control en tiempo real.`
              : "Selecciona una máquina o gestiona tus trabajos e incidencias."
          }
        />
      </div>

      {/* Menú principal moderno con botones 100% uniformes */}
      <section className="mt-5 sm:mt-6">
        <div className="flex items-center justify-between mb-3 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Menú principal
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[
            ...(me.data?.isAdmin || !!dataMachines.data?.length
              ? [
                  {
                    to: "/telemetria",
                    icon: Activity,
                    title: "Datos de máquinas",
                    subtitle: "Telemetría y estado en tiempo real",
                  },
                ]
              : []),
            {
              to: "/mis-partes",
              icon: FileText,
              title: "Mis Partes de Trabajo",
              subtitle: me.data?.isAdmin
                ? "Vista de cliente: horas, firmas y PDFs"
                : "Partes de tu empresa, firmas y PDFs",
            },
            ...(me.data?.canReports
              ? [
                  {
                    to: "/partes",
                    icon: ClipboardList,
                    title: "Gestión de partes",
                    subtitle: "Redactar, firmar y cerrar partes",
                  },
                ]
              : []),
            {
              to: "/trabajos",
              icon: Wrench,
              title: "Trabajos",
              subtitle: "Estado y tareas del servicio técnico",
            },
            ...(me.data?.isAdmin || me.data?.canAverias
              ? [
                  {
                    to: "/averias",
                    icon: AlertTriangle,
                    title: "Averías / Fallos",
                    subtitle: me.data?.isAdmin
                      ? "Gestionar avisos de avería"
                      : "Avisar de avería con fotos",
                  },
                ]
              : []),
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="group flex items-center gap-3.5 rounded-2xl border border-border/80 bg-card/95 backdrop-blur-xs p-4 min-h-[76px] shadow-xs transition-all duration-200 hover:border-primary/60 hover:bg-card hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/15 group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary transition-colors shadow-2xs">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <span className="block font-bold text-sm text-foreground group-hover:text-primary transition-colors truncate">
                    {item.title}
                  </span>
                  <span className="block text-xs text-muted-foreground truncate mt-0.5">
                    {item.subtitle}
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground/70 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Lista de componentes críticos con horas restantes (HH:MM:SS) si el usuario tiene elementos asignados */}
      {(() => {
        const critItems = portalCritical.data ?? [];
        const hasCritical = critItems.length > 0;
        const shouldShowMachinesSection = !hasCritical || showMachinesView;

        return (
          <>
            {hasCritical && (
              <section className="mt-6 sm:mt-7 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Gauge className="h-3.5 w-3.5 text-primary" />
                    Mantenimiento y vida útil ({critItems.length})
                  </h2>
                  <Button
                    type="button"
                    size="sm"
                    variant={showMachinesView ? "default" : "outline"}
                    onClick={() => setShowMachinesView((v) => !v)}
                    className="rounded-xl h-8 px-3 text-xs font-semibold gap-1.5 cursor-pointer"
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>
                      {showMachinesView
                        ? "Ocultar máquinas"
                        : `Ver máquinas (${machinesCount})`}
                    </span>
                  </Button>
                </div>

                {!showMachinesView && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {critItems.map((it) => {
                      const st = computeCriticalStatus(it, critTick);
                      const mats = getItemMaterials(it);
                      const barColor = st.isOverdue
                        ? "bg-destructive"
                        : st.isWarning
                          ? "bg-amber-500"
                          : "bg-emerald-500";
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => setSelectedCritical(it)}
                          className={`group w-full text-left rounded-2xl border p-4 shadow-xs space-y-2.5 transition-all cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99] ${
                            st.isOverdue
                              ? "border-destructive/50 bg-destructive/5 hover:border-destructive/80"
                              : st.isWarning
                                ? "border-amber-500/50 bg-amber-500/5 hover:border-amber-500/80"
                                : "border-border bg-card hover:border-primary/60"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-foreground group-hover:text-primary transition-colors truncate">
                                {it.componentName}
                              </p>
                              <p className="text-xs text-muted-foreground truncate">
                                {[it.machineName, it.clientName].filter(Boolean).join(" · ")}
                              </p>
                            </div>
                            {st.isOverdue ? (
                              <Badge className="bg-destructive text-destructive-foreground gap-1 font-mono text-[11px] shrink-0">
                                <AlertTriangle className="h-3 w-3" /> +{formatHoursHMS(st.remainingHours)}
                              </Badge>
                            ) : st.isWarning ? (
                              <Badge className="bg-amber-500 text-white gap-1 font-mono text-[11px] shrink-0">
                                <AlertTriangle className="h-3 w-3" /> {formatHoursHMS(st.remainingHours)}
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 gap-1 font-mono text-[11px] shrink-0"
                              >
                                <CheckCircle2 className="h-3 w-3" /> {formatHoursHMS(st.remainingHours)}
                              </Badge>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-muted-foreground font-mono">
                              <span>
                                Uso: {formatHoursHMS(st.hoursUsed)} / {formatHoursHMS(it.lifespanHours)}
                              </span>
                              <span className="font-bold text-foreground">{st.percentUsed}%</span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-muted overflow-hidden border border-border/50">
                              <div
                                className={`h-full transition-all ${barColor}`}
                                style={{ width: `${st.percentUsed}%` }}
                              />
                            </div>
                          </div>

                          {mats.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {mats.map((m, idx) => (
                                <Badge
                                  key={idx}
                                  variant="outline"
                                  className="text-[10px] gap-1 bg-background/80"
                                >
                                  <Package className="h-2.5 w-2.5 text-primary" />
                                  {m.qty && m.qty !== "1" ? `${m.qty}x ` : ""}
                                  {[m.code, m.name].filter(Boolean).join(" — ")}
                                </Badge>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                it.timerRunning
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {it.timerRunning ? (
                                <>
                                  <Play className="h-3 w-3 fill-current" /> En marcha
                                </>
                              ) : (
                                <>
                                  <Pause className="h-3 w-3" /> En pausa
                                </>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1 font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
                              Ver detalles <ChevronRight className="h-3 w-3" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Sección de máquinas con encuadre automático */}
            {shouldShowMachinesSection && (
              <div className="mt-7 sm:mt-8 flex-1">
        <div className="flex items-center justify-between mb-3 px-0.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {machinesCount === 0 ? "Máquinas disponibles" : `Máquinas disponibles (${machinesCount})`}
          </h2>
          {machinesCount > 0 && (
            <span className="text-[11px] text-muted-foreground">
              Toca para abrir la pantalla remota
            </span>
          )}
        </div>

        {machines.isLoading && (
          <div className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground shadow-xs">
            <p className="text-sm">Cargando máquinas…</p>
          </div>
        )}

        {!machines.isLoading && machinesCount === 0 && (
          <div className="rounded-3xl border border-dashed border-border/90 bg-card/70 backdrop-blur p-7 sm:p-9 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-3.5">
              <IndustrialHmiIcon className="h-8 w-8" />
            </div>
            <h3 className="text-base sm:text-lg font-bold text-foreground">
              Sin máquinas remotas asignadas
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
              Tu cuenta está activa en Gruper Remote. Cuando los técnicos configuren tus equipos con pantalla remota, aparecerán aquí para conectarte.
            </p>
            {(me.data?.isAdmin || me.data?.canAverias) && (
              <Button
                asChild
                className="mt-5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm h-10 px-4 shadow-xs cursor-pointer"
              >
                <Link to="/averias">
                  <Wrench className="h-4 w-4 mr-2" /> Dar aviso de avería en maquinaria
                </Link>
              </Button>
            )}
          </div>
        )}

        {!machines.isLoading && machinesCount > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {machinesList.map((m) => (
              <div
                key={m.id}
                className="flex flex-col rounded-2xl border border-border bg-card shadow-xs transition hover:border-primary/80 hover:shadow-md overflow-hidden"
              >
                <Link
                  to="/maquina/$id"
                  params={{ id: m.id }}
                  className="group flex items-center gap-3.5 sm:gap-4 p-4 sm:p-4.5 active:scale-[0.98] transition cursor-pointer flex-1"
                >
                  {/* Icono HMI Industrial */}
                  <span className="grid h-13 w-13 sm:h-14 sm:w-14 shrink-0 place-items-center rounded-2xl bg-primary/10 border border-primary/20 text-primary group-hover:bg-primary/20 transition-colors shadow-2xs">
                    <IndustrialHmiIcon className="h-8 w-8 sm:h-9 sm:w-9" />
                  </span>

                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-sm sm:text-base truncate text-foreground group-hover:text-primary transition-colors">
                      {m.name}
                    </span>

                    {/* Piloto LED azul del logo y texto de estado conexión activa */}
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 shrink-0 bg-primary shadow-[0_0_8px_#259ffd]" />
                      <span className="text-[11px] sm:text-xs font-semibold text-foreground/90">
                        Estado: <span className="text-primary font-bold">Conexión activa</span>
                      </span>
                    </div>

                    {m.description && (
                      <span className="block text-xs text-muted-foreground line-clamp-1 mt-0.5">
                        {m.description}
                      </span>
                    )}
                  </span>

                  <span className="flex items-center gap-1 text-xs font-semibold text-primary shrink-0 opacity-80 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all">
                    <span className="hidden sm:inline">Abrir</span>
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </Link>

                {me.data?.canMachineHistory && (
                  <button
                    type="button"
                    onClick={() => setHistoryMachine({ id: m.id, name: m.name })}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-border/60 bg-muted/35 hover:bg-primary/10 text-xs font-semibold text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <History className="h-3.5 w-3.5 text-primary" />
                      Historial de partes firmados
                    </span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
            )}
          </>
        );
      })()}

      <footer className="flex flex-col items-center gap-3 pt-8 pb-4">
        <AboutLink />
        <ContactLink />
      </footer>

      <MachineHistoryDialog
        machine={historyMachine}
        onClose={() => setHistoryMachine(null)}
      />

      <Dialog
        open={!!selectedCritical}
        onOpenChange={(open) => {
          if (!open) setSelectedCritical(null);
        }}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl border-border bg-card text-foreground">
          {selectedCritical && (() => {
            const st = computeCriticalStatus(selectedCritical, critTick);
            const mats = getItemMaterials(selectedCritical);
            const barColor = st.isOverdue
              ? "bg-destructive"
              : st.isWarning
                ? "bg-amber-500"
                : "bg-emerald-500";
            return (
              <>
                <DialogHeader className="space-y-1.5 text-left">
                  <div className="flex items-start justify-between gap-3 pr-6">
                    <div className="min-w-0">
                      <DialogTitle className="text-lg font-bold text-foreground">
                        {selectedCritical.componentName}
                      </DialogTitle>
                      <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                        {[selectedCritical.machineName, selectedCritical.clientName]
                          .filter(Boolean)
                          .join(" · ")}
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>

                <div className="space-y-4 py-1">
                  {/* Estado y cuenta atrás */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      st.isOverdue
                        ? "border-destructive/40 bg-destructive/5"
                        : st.isWarning
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-emerald-500/30 bg-emerald-500/5"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {st.isOverdue ? (
                          <Badge className="bg-destructive text-destructive-foreground gap-1 font-mono text-xs px-2.5 py-1">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Vencido +{formatHoursHMS(st.remainingHours)}
                          </Badge>
                        ) : st.isWarning ? (
                          <Badge className="bg-amber-500 text-white gap-1 font-mono text-xs px-2.5 py-1">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Faltan {formatHoursHMS(st.remainingHours)}
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 gap-1 font-mono text-xs px-2.5 py-1"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Faltan {formatHoursHMS(st.remainingHours)}
                          </Badge>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          selectedCritical.timerRunning
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-muted-foreground"
                        }`}
                      >
                        {selectedCritical.timerRunning ? (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" /> Descontando en vivo
                          </>
                        ) : (
                          <>
                            <Pause className="h-3.5 w-3.5" /> En pausa
                          </>
                        )}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground font-mono">
                        <span>
                          Uso: {formatHoursHMS(st.hoursUsed)} / {formatHoursHMS(selectedCritical.lifespanHours)}
                        </span>
                        <span className="font-bold text-foreground">{st.percentUsed}%</span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden border border-border/50">
                        <div
                          className={`h-full transition-all ${barColor}`}
                          style={{ width: `${st.percentUsed}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Detalles / observaciones del administrador */}
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-primary" />
                      Detalles y observaciones
                    </h4>
                    <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-sm text-foreground leading-relaxed whitespace-pre-wrap">
                      {selectedCritical.details?.trim()
                        ? selectedCritical.details.trim()
                        : "Sin observaciones adicionales registradas para este elemento."}
                    </div>
                  </div>

                  {/* Materiales / Repuestos */}
                  {mats.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <Package className="h-3.5 w-3.5 text-primary" />
                        Materiales / Repuestos ({mats.length})
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {mats.map((m, idx) => (
                          <Badge
                            key={idx}
                            variant="outline"
                            className="text-xs gap-1.5 bg-background px-2.5 py-1 text-foreground border-border"
                          >
                            <Package className="h-3 w-3 text-primary" />
                            {m.qty && m.qty !== "1" ? `${m.qty}x ` : ""}
                            {[m.code, m.name].filter(Boolean).join(" — ")}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    onClick={() => setSelectedCritical(null)}
                    className="w-full sm:w-auto rounded-xl font-semibold cursor-pointer"
                  >
                    Cerrar
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </main>
  );
}
