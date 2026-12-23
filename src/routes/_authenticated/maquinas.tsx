import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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
  Plus,
  Search,
  LayoutGrid,
  List,
  Home,
  X,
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
import {
  GreetingWeatherCard,
  formatGreetingName,
  getGreetingData,
} from "@/components/GreetingWeatherCard";
import {
  SettingsDropdown,
  SETTINGS_SUBMENUS,
} from "@/components/SettingsDropdown";
import { MachineHistoryDialog } from "@/components/MachineHistoryDialog";
import { AppChangelogButton } from "@/components/AppChangelogButton";
import { cn } from "@/lib/utils";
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

function MachineWave({ variant = "blue" }: { variant?: "blue" | "emerald" }) {
  const stroke = variant === "emerald" ? "#34d399" : "#259ffd";
  const gradId = variant === "emerald" ? "wave-em" : "wave-bl";
  return (
    <svg
      viewBox="0 0 240 44"
      className="w-full h-9 opacity-85"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path
        d={
          variant === "emerald"
            ? "M0,26 C25,14 45,32 72,22 C98,12 118,30 146,18 C174,8 200,28 240,16 L240,44 L0,44 Z"
            : "M0,24 C28,10 52,34 80,20 C108,8 134,30 162,22 C190,14 214,26 240,14 L240,44 L0,44 Z"
        }
        fill={`url(#${gradId})`}
      />
      <path
        d={
          variant === "emerald"
            ? "M0,26 C25,14 45,32 72,22 C98,12 118,30 146,18 C174,8 200,28 240,16"
            : "M0,24 C28,10 52,34 80,20 C108,8 134,30 162,22 C190,14 214,26 240,14"
        }
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Machines() {
  const me = useMe();
  const navigate = useNavigate();
  const [historyMachine, setHistoryMachine] = useState<{ id: string; name: string } | null>(null);
  const [showMachinesView, setShowMachinesView] = useState(false);
  const [selectedCritical, setSelectedCritical] = useState<CriticalComponentItem | null>(null);
  const [critTick, setCritTick] = useState<number>(() => Date.now());
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<"all" | "active" | "maintenance">("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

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

  const dataMachines = useQuery({
    queryKey: ["telemetry-machines"],
    enabled: !!me.data,
    queryFn: () => listDataMachines(),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });

  const machines = useQuery({
    queryKey: ["machines", me.data?.id],
    enabled: !!me.data,
    queryFn: async () => {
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

  const isAdmin = !!me.data?.isAdmin;
  const canReports = !!me.data?.canReports;
  const canAverias = isAdmin || !!me.data?.canAverias;
  const canTelemetry = isAdmin || !!dataMachines.data?.length;
  const canStock = !!me.data?.canStock;
  const canCreateClients = !!me.data?.canCreateClients;
  const canSettings = isAdmin || canStock || canCreateClients;

  const machinesList = machines.data ?? [];
  const machinesCount = machinesList.length;
  const critItems = portalCritical.data ?? [];
  const hasCritical = critItems.length > 0;

  const q = searchQuery.trim().toLowerCase();
  const filteredMachines = useMemo(() => {
    if (!q) return machinesList;
    return machinesList.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.description ?? "").toLowerCase().includes(q),
    );
  }, [machinesList, q]);

  const filteredCritical = useMemo(() => {
    if (!q) return critItems;
    return critItems.filter(
      (it) =>
        it.componentName.toLowerCase().includes(q) ||
        (it.machineName ?? "").toLowerCase().includes(q) ||
        (it.clientName ?? "").toLowerCase().includes(q),
    );
  }, [critItems, q]);

  const { greeting } = getGreetingData();
  const displayName = formatGreetingName(me.data?.username);
  const roleLabel = isAdmin
    ? "Panel Administrador"
    : canReports
      ? "Panel Técnico"
      : "Portal Cliente";
  const initials = (displayName || "G").slice(0, 2).toUpperCase();

  const mainModules = [
    { to: "/maquinas", icon: LayoutGrid, label: "Dashboard", active: true },
    ...(canTelemetry
      ? [{ to: "/telemetria", icon: Activity, label: "Datos de máquinas", active: false }]
      : []),
    { to: "/mis-partes", icon: FileText, label: "Mis Partes de Trabajo", active: false },
    ...(canReports
      ? [{ to: "/partes", icon: ClipboardList, label: "Gestión de partes", active: false }]
      : []),
    { to: "/trabajos", icon: Wrench, label: "Trabajos y SAT", active: false },
    ...(canAverias
      ? [{ to: "/averias", icon: AlertTriangle, label: "Averías / Fallos", active: false }]
      : []),
  ];

  const adminSidebarCategories: Array<{
    key: "equipos" | "partes" | "sistema";
    title: string;
  }> = [
    { key: "equipos", title: "Equipos y Clientes" },
    { key: "partes", title: "Partes y Operaciones" },
    { key: "sistema", title: "Sistema" },
  ];

  const getCategoryItems = (cat: "equipos" | "partes" | "sistema") =>
    SETTINGS_SUBMENUS.filter((s) => {
      if (s.category !== cat) return false;
      if (isAdmin) return true;
      if (s.value === "stock" && canStock) return true;
      if (s.value === "clients" && canCreateClients) return true;
      return false;
    });

  const handleOpenSettings = (tab = "machines") => {
    void navigate({ to: "/admin", search: { tab } });
  };

  const quickActions = [
    ...(canTelemetry
      ? [{ to: "/telemetria", icon: Activity, label: "Datos", tone: "blue" as const }]
      : []),
    {
      to: canReports ? "/partes" : "/mis-partes",
      icon: FileText,
      label: "Partes",
      tone: "blue" as const,
    },
    { to: "/trabajos", icon: Wrench, label: "SAT", tone: "blue" as const },
    ...(canAverias
      ? [{ to: "/averias", icon: AlertTriangle, label: "Averías", tone: "amber" as const }]
      : []),
  ];

  const shouldShowCriticalCards =
    hasCritical && (filterTab === "maintenance" || (!showMachinesView && filterTab === "all"));
  const shouldShowMachinesSection =
    filterTab !== "maintenance" && (!hasCritical || showMachinesView || filterTab === "active");

  return (
    <div className="min-h-screen bg-hero flex w-full">
      {/* ==================== SIDEBAR ESCRITORIO (lg+) ==================== */}
      <aside className="hidden lg:flex lg:flex-col w-60 xl:w-64 shrink-0 border-r border-border/70 bg-card/65 backdrop-blur-xl sticky top-0 h-screen overflow-y-auto scrollbar-thin">
        <div className="px-5 pt-5 pb-4 border-b border-border/60">
          <Link to="/maquinas" className="inline-flex items-center">
            <img
              src={logo.url}
              alt="Gruper"
              width={1076}
              height={343}
              className="h-9 w-auto"
            />
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5">
          {/* Módulos principales */}
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
              Módulos principales
            </p>
            {mainModules.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors",
                    item.active
                      ? "bg-primary/15 text-primary font-semibold border border-primary/25 shadow-2xs"
                      : "text-foreground/80 hover:bg-muted/70 hover:text-foreground border border-transparent",
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      item.active ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>

          {/* Secciones de administración según permisos */}
          {canSettings &&
            adminSidebarCategories.map((cat) => {
              const items = getCategoryItems(cat.key);
              if (items.length === 0) return null;
              return (
                <div key={cat.key} className="space-y-1">
                  <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                    {cat.title}
                  </p>
                  {items.map((sub) => {
                    const Icon = sub.icon;
                    return (
                      <button
                        key={sub.value}
                        type="button"
                        onClick={() => handleOpenSettings(sub.value)}
                        className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-[13px] font-medium text-foreground/75 hover:bg-muted/70 hover:text-foreground transition-colors cursor-pointer text-left"
                      >
                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
        </nav>

        <div className="px-4 py-3 border-t border-border/60 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <AboutLink />
          <ContactLink />
        </div>
      </aside>

      {/* ==================== CONTENIDO PRINCIPAL ==================== */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* TOPBAR ESCRITORIO (lg+) */}
        <header className="hidden lg:flex items-center justify-between h-16 px-6 xl:px-8 border-b border-border/70 bg-card/55 backdrop-blur-xl sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary border border-primary/25 font-bold text-xs">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground truncate leading-tight">
                {greeting}
                {displayName ? `, ${displayName}` : ""}
              </p>
              <p className="text-[11px] text-muted-foreground truncate leading-tight">
                {roleLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <SettingsDropdown />
            <AppChangelogButton />
            <Button
              variant="outline"
              onClick={logout}
              aria-label="Cerrar sesión"
              className="rounded-xl border border-border/80 bg-card h-9 sm:h-10 px-3.5 text-xs sm:text-sm font-semibold shadow-2xs hover:border-destructive/40 hover:text-destructive hover:bg-destructive/10 active:scale-95 transition-all text-muted-foreground cursor-pointer gap-2"
            >
              <LogOut className="h-4 w-4" />
              <span>Salir</span>
            </Button>
          </div>
        </header>

        {/* CABECERA MÓVIL (< lg) */}
        <header className="lg:hidden sticky top-0 z-30 bg-background/75 backdrop-blur-xl border-b border-border/40 safe-top">
          <div className="flex items-center justify-between px-4 py-2.5">
            <AppChangelogButton />
            <Link to="/maquinas" className="inline-flex items-center">
              <img
                src={logo.url}
                alt="Gruper"
                width={1076}
                height={343}
                className="h-8 w-auto"
              />
            </Link>
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              aria-label="Cerrar sesión"
              className="h-9 w-9 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <LogOut className="h-4.5 w-4.5" />
            </Button>
          </div>
        </header>

        {/* ÁREA DE CONTENIDO */}
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 xl:px-8 pt-4 lg:pt-6 pb-28 lg:pb-24 space-y-5">
          {/* Hero escritorio */}
          <div className="hidden lg:block">
            <GreetingWeatherCard
              userName={me.data?.username}
              subtitle={
                machinesCount === 0 && !machines.isLoading
                  ? "Actualmente no tienes máquinas con pantalla remota asignadas a tu cuenta."
                  : machinesCount === 1
                    ? "Tienes 1 máquina disponible para acceso y control en tiempo real."
                    : machinesCount > 1
                      ? `Tienes ${machinesCount} máquinas disponibles para acceso y control en tiempo real.`
                      : "Selecciona una máquina o gestiona tus trabajos e incidencias."
              }
              actions={
                canReports || canAverias ? (
                  <>
                    {canReports && (
                      <Button
                        asChild
                        className="rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold h-10 px-4 shadow-xs cursor-pointer gap-2 justify-center"
                      >
                        <Link to="/partes">
                          <Plus className="h-4 w-4" />
                          Nuevo Parte
                        </Link>
                      </Button>
                    )}
                    {canAverias && (
                      <Button
                        asChild
                        variant="outline"
                        className="rounded-xl border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 hover:border-amber-500 font-semibold h-10 px-4 cursor-pointer gap-2 justify-center"
                      >
                        <Link to="/averias">
                          <AlertTriangle className="h-4 w-4" />
                          Reportar Avería
                        </Link>
                      </Button>
                    )}
                  </>
                ) : undefined
              }
            />
          </div>

          {/* Hero compacto móvil */}
          <div className="lg:hidden space-y-3.5">
            <GreetingWeatherCard
              compact
              userName={me.data?.username}
              subtitle={
                machinesCount === 0 && !machines.isLoading
                  ? "Sin máquinas remotas"
                  : machinesCount === 1
                    ? "1 máquina en línea"
                    : machinesCount > 1
                      ? `${machinesCount} máquinas en línea`
                      : "Cargando..."
              }
            />

            {/* Buscador móvil */}
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar máquinas, componentes..."
                className="w-full h-10 pl-10 pr-9 rounded-2xl border border-border/80 bg-card/85 backdrop-blur text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/60 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* 4 botones circulares rápidos móvil */}
            <div className="flex items-center justify-around gap-2 py-1">
              {quickActions.map((act) => {
                const Icon = act.icon;
                const isAmber = act.tone === "amber";
                return (
                  <Link
                    key={act.to}
                    to={act.to}
                    className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                  >
                    <span
                      className={cn(
                        "flex h-12 w-12 items-center justify-center rounded-full border shadow-xs transition-colors",
                        isAmber
                          ? "border-amber-500/50 bg-amber-500/10 text-amber-500 group-hover:bg-amber-500/20"
                          : "border-primary/25 bg-card/90 text-primary group-hover:bg-primary group-hover:text-primary-foreground",
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="text-[11px] font-semibold text-foreground/90">
                      {act.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Barra de pestañas de filtro + toggle grid/list */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => {
                  setFilterTab("all");
                  if (hasCritical) setShowMachinesView(false);
                }}
                className={cn(
                  "px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border",
                  filterTab === "all"
                    ? "bg-foreground text-background border-foreground shadow-2xs"
                    : "bg-card/80 text-muted-foreground border-border/70 hover:text-foreground hover:border-border",
                )}
              >
                Todas ({machinesCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterTab("active");
                  setShowMachinesView(true);
                }}
                className={cn(
                  "px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border",
                  filterTab === "active"
                    ? "bg-foreground text-background border-foreground shadow-2xs"
                    : "bg-card/80 text-muted-foreground border-border/70 hover:text-foreground hover:border-border",
                )}
              >
                Activas ({machinesCount})
              </button>
              {hasCritical && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterTab("maintenance");
                    setShowMachinesView(false);
                  }}
                  className={cn(
                    "px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border",
                    filterTab === "maintenance"
                      ? "bg-foreground text-background border-foreground shadow-2xs"
                      : "bg-card/80 text-muted-foreground border-border/70 hover:text-foreground hover:border-border",
                  )}
                >
                  Mantenimiento ({critItems.length})
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hasCritical && (
                <Button
                  type="button"
                  size="sm"
                  variant={showMachinesView ? "default" : "outline"}
                  onClick={() => {
                    const next = !showMachinesView;
                    setShowMachinesView(next);
                    setFilterTab(next ? "active" : "maintenance");
                  }}
                  className="hidden sm:inline-flex rounded-xl h-8 px-3 text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>
                    {showMachinesView ? "Ver mantenimiento" : `Ver máquinas (${machinesCount})`}
                  </span>
                </Button>
              )}

              <div className="hidden lg:flex items-center rounded-xl border border-border/80 bg-card/80 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-label="Vista cuadrícula"
                  className={cn(
                    "p-1.5 rounded-lg transition-colors cursor-pointer",
                    viewMode === "grid"
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  aria-label="Vista lista"
                  className={cn(
                    "p-1.5 rounded-lg transition-colors cursor-pointer",
                    viewMode === "list"
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Lista de componentes críticos con cuenta atrás en vivo (si el usuario tiene elementos asignados) */}
          {shouldShowCriticalCards && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Gauge className="h-3.5 w-3.5 text-primary" />
                  Mantenimiento y vida útil ({filteredCritical.length})
                </h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setShowMachinesView(true);
                    setFilterTab("active");
                  }}
                  className="sm:hidden rounded-xl h-8 px-3 text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>Ver máquinas ({machinesCount})</span>
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredCritical.map((it) => {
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
                      className={cn(
                        "group w-full text-left rounded-2xl border p-4 shadow-xs space-y-2.5 transition-all cursor-pointer hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99]",
                        st.isOverdue
                          ? "border-destructive/50 bg-destructive/5 hover:border-destructive/80"
                          : st.isWarning
                            ? "border-amber-500/50 bg-amber-500/5 hover:border-amber-500/80"
                            : "border-border bg-card/90 hover:border-primary/60",
                      )}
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
                          className={cn(
                            "inline-flex items-center gap-1 font-medium",
                            it.timerRunning
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-muted-foreground",
                          )}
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
            </section>
          )}

          {/* Sección de máquinas */}
          {shouldShowMachinesSection && (
            <section className="space-y-3">
              {machines.isLoading && (
                <div className="rounded-2xl border border-border bg-card/80 p-8 text-center text-muted-foreground shadow-xs">
                  <p className="text-sm">Cargando máquinas…</p>
                </div>
              )}

              {!machines.isLoading && filteredMachines.length === 0 && (
                <div className="rounded-3xl border border-dashed border-border/90 bg-card/70 backdrop-blur p-7 sm:p-9 text-center shadow-xs">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-3.5">
                    <IndustrialHmiIcon className="h-8 w-8" />
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-foreground">
                    {q ? "Sin resultados para tu búsqueda" : "Sin máquinas remotas asignadas"}
                  </h3>
                  <p className="mt-1.5 text-xs sm:text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                    {q
                      ? `No se encontraron máquinas que coincidan con "${searchQuery}".`
                      : "Tu cuenta está activa en Gruper Remote. Cuando los técnicos configuren tus equipos con pantalla remota, aparecerán aquí para conectarte."}
                  </p>
                  {!q && canAverias && (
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

              {!machines.isLoading && filteredMachines.length > 0 && (
                <div
                  className={cn(
                    viewMode === "list"
                      ? "flex flex-col gap-2.5"
                      : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5",
                  )}
                >
                  {filteredMachines.map((m, idx) => {
                    const waveVariant = idx % 3 === 2 ? "emerald" : "blue";
                    if (viewMode === "list") {
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card/85 backdrop-blur-sm p-3.5 sm:px-5 shadow-xs hover:border-primary/60 transition-all"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                              <IndustrialHmiIcon className="h-6 w-6" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-foreground truncate">
                                {m.name}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                                <span className="text-[11px] font-medium text-muted-foreground">
                                  Conexión activa
                                  {m.description ? ` · ${m.description}` : ""}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                            <Button
                              asChild
                              size="sm"
                              className="flex-1 sm:flex-none rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold h-9 px-4 cursor-pointer"
                            >
                              <Link to="/maquina/$id" params={{ id: m.id }}>
                                Abrir HMI →
                              </Link>
                            </Button>
                            {me.data?.canMachineHistory && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setHistoryMachine({ id: m.id, name: m.name })}
                                className="flex-1 sm:flex-none rounded-xl border-border/80 h-9 px-3.5 font-semibold cursor-pointer gap-1.5"
                              >
                                <History className="h-3.5 w-3.5" />
                                Historial
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={m.id}
                        className="flex flex-col rounded-2xl border border-border/80 bg-card/85 backdrop-blur-sm p-4 shadow-xs transition-all hover:border-primary/60 hover:shadow-md"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-bold text-sm sm:text-[15px] text-foreground truncate">
                              {m.name}
                            </h3>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399] shrink-0" />
                              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                Conexión activa
                              </span>
                            </div>
                          </div>
                          <span className="lg:hidden inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            En línea
                          </span>
                        </div>

                        {/* Gráfico decorativo tipo onda Apple */}
                        <div className="my-2.5">
                          <MachineWave variant={waveVariant} />
                        </div>

                        {m.description && (
                          <p className="text-[11px] text-muted-foreground truncate mb-2.5">
                            {m.description}
                          </p>
                        )}

                        <div className="mt-auto flex items-center gap-2 pt-1">
                          <Button
                            asChild
                            size="sm"
                            className="flex-1 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold h-9 text-xs cursor-pointer"
                          >
                            <Link to="/maquina/$id" params={{ id: m.id }}>
                              Abrir HMI →
                            </Link>
                          </Button>
                          {me.data?.canMachineHistory && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setHistoryMachine({ id: m.id, name: m.name })}
                              className="flex-1 rounded-xl border-border/80 bg-background/50 hover:bg-muted font-semibold h-9 text-xs cursor-pointer"
                            >
                              Historial
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Footer móvil */}
          <footer className="lg:hidden flex flex-col items-center gap-3 pt-4 pb-2">
            <AboutLink />
            <ContactLink />
          </footer>
        </main>
      </div>

      {/* ==================== DOCK FLOTANTE ESCRITORIO (lg+) ==================== */}
      <nav
        aria-label="Accesos rápidos"
        className="hidden lg:flex items-center gap-1 fixed bottom-5 left-1/2 lg:left-[calc(50%+120px)] xl:left-[calc(50%+128px)] -translate-x-1/2 z-30 rounded-2xl border border-border/80 bg-card/80 backdrop-blur-xl px-2.5 py-2 shadow-xl"
      >
        {canTelemetry && (
          <Link
            to="/telemetria"
            className="flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
          >
            <Activity className="h-4.5 w-4.5" />
            <span className="text-[10px] font-semibold">Datos</span>
          </Link>
        )}
        <Link
          to={canReports ? "/partes" : "/mis-partes"}
          className="flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
        >
          <FileText className="h-4.5 w-4.5" />
          <span className="text-[10px] font-semibold">Partes</span>
        </Link>
        {canAverias && (
          <Link
            to="/averias"
            className="flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10 transition-colors"
          >
            <AlertTriangle className="h-4.5 w-4.5" />
            <span className="text-[10px] font-semibold">Averías</span>
          </Link>
        )}
        <Link
          to="/trabajos"
          className="flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
        >
          <Wrench className="h-4.5 w-4.5" />
          <span className="text-[10px] font-semibold">SAT</span>
        </Link>
        {canSettings && (
          <button
            type="button"
            onClick={() => handleOpenSettings("machines")}
            className="flex flex-col items-center gap-1 px-4 py-1.5 rounded-xl text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
          >
            <Settings className="h-4.5 w-4.5" />
            <span className="text-[10px] font-semibold">Ajustes</span>
          </button>
        )}
      </nav>

      {/* ==================== TAB BAR INFERIOR MÓVIL (< lg) ==================== */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border/80 bg-card/88 backdrop-blur-xl safe-bottom"
      >
        <div className="grid grid-cols-5 h-16 items-center px-1">
          <button
            type="button"
            onClick={() => {
              setFilterTab("all");
              setShowMachinesView(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-1 h-full cursor-pointer transition-colors",
              filterTab === "all" && !showMachinesView
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Home className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterTab("active");
              setShowMachinesView(true);
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-1 h-full cursor-pointer transition-colors",
              filterTab === "active" || showMachinesView
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Monitor className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Máquinas</span>
          </button>

          <Link
            to={canReports ? "/partes" : "/mis-partes"}
            className="flex flex-col items-center justify-center gap-1 h-full text-muted-foreground hover:text-primary transition-colors"
          >
            <Plus className="h-5 w-5" />
            <span className="text-[10px] font-semibold">+ Parte</span>
          </Link>

          <Link
            to={canAverias ? "/averias" : "/trabajos"}
            className="flex flex-col items-center justify-center gap-1 h-full text-muted-foreground hover:text-amber-500 transition-colors"
          >
            {canAverias ? (
              <>
                <AlertTriangle className="h-5 w-5" />
                <span className="text-[10px] font-semibold">Averías</span>
              </>
            ) : (
              <>
                <Wrench className="h-5 w-5" />
                <span className="text-[10px] font-semibold">SAT</span>
              </>
            )}
          </Link>

          {canSettings ? (
            <button
              type="button"
              onClick={() => handleOpenSettings("machines")}
              className="flex flex-col items-center justify-center gap-1 h-full text-muted-foreground hover:text-primary cursor-pointer transition-colors"
            >
              <Settings className="h-5 w-5" />
              <span className="text-[10px] font-semibold">Ajustes</span>
            </button>
          ) : (
            <Link
              to="/trabajos"
              className="flex flex-col items-center justify-center gap-1 h-full text-muted-foreground hover:text-primary transition-colors"
            >
              <Wrench className="h-5 w-5" />
              <span className="text-[10px] font-semibold">SAT</span>
            </Link>
          )}
        </div>
      </nav>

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
                  <div
                    className={cn(
                      "rounded-xl border p-3.5 space-y-2.5",
                      st.isOverdue
                        ? "border-destructive/40 bg-destructive/5"
                        : st.isWarning
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-emerald-500/30 bg-emerald-500/5",
                    )}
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
                        className={cn(
                          "inline-flex items-center gap-1.5 text-xs font-semibold",
                          selectedCritical.timerRunning
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-muted-foreground",
                        )}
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
    </div>
  );
}
