import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertTriangle,
  ClipboardList,
  FileText,
  Info,
  LayoutGrid,
  MessageCircle,
  Wrench,
} from "lucide-react";
import { useMe } from "@/lib/useRole";
import { listTelemetryMachines } from "@/lib/telemetry.functions";
import { SETTINGS_SUBMENUS } from "@/components/SettingsDropdown";
import { cn } from "@/lib/utils";
import logo from "@/assets/gruper-logo.png.asset.json";

export function AppSidebar() {
  const me = useMe();
  const navigate = useNavigate();
  const currentPath = useRouterState({ select: (s) => s.location.pathname });
  const currentSearch = useRouterState({
    select: (s) => s.location.search as { tab?: string } | undefined,
  });

  const listDataMachines = useServerFn(listTelemetryMachines);
  const dataMachines = useQuery({
    queryKey: ["telemetry-machines"],
    enabled: !!me.data,
    queryFn: () => listDataMachines(),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });

  const isAdmin = !!me.data?.isAdmin;
  const canReports = !!me.data?.canReports;
  const canAverias = isAdmin || !!me.data?.canAverias;
  const canTelemetry = isAdmin || !!dataMachines.data?.length;
  const canStock = !!me.data?.canStock;
  const canCreateClients = !!me.data?.canCreateClients;
  const canSettings = isAdmin || canStock || canCreateClients;

  const mainModules = [
    { to: "/maquinas", icon: LayoutGrid, label: "Dashboard" },
    ...(canTelemetry
      ? [{ to: "/telemetria", icon: Activity, label: "Datos de máquinas" }]
      : []),
    { to: "/mis-partes", icon: FileText, label: "Mis Partes de Trabajo" },
    ...(canReports
      ? [{ to: "/partes", icon: ClipboardList, label: "Gestión de partes" }]
      : []),
    { to: "/trabajos", icon: Wrench, label: "Trabajos y SAT" },
    ...(canAverias
      ? [{ to: "/averias", icon: AlertTriangle, label: "Averías / Fallos" }]
      : []),
  ];

  const adminCategories: Array<{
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

  const isAdminRoute = currentPath === "/admin";
  const activeAdminTab = currentSearch?.tab ?? "machines";

  const handleOpenSettings = (tab: string) => {
    void navigate({ to: "/admin", search: { tab } });
  };

  return (
    <aside className="hidden lg:flex lg:flex-col w-60 xl:w-64 shrink-0 border-r border-border/70 bg-card/65 backdrop-blur-xl sticky top-0 h-screen overflow-y-auto overflow-x-hidden scrollbar-thin">
      <div className="px-5 pt-5 pb-4 border-b border-border/60 shrink-0">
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

      <nav className="flex-1 px-3 py-4 space-y-5 min-w-0">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
            Módulos principales
          </p>
          {mainModules.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.to === "/maquinas"
                ? currentPath === "/maquinas"
                : currentPath === item.to || currentPath.startsWith(`${item.to}/`) ||
                  (item.to === "/partes" && currentPath.startsWith("/parte/"));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors min-w-0",
                  isActive
                    ? "bg-primary/15 text-primary font-semibold border border-primary/25 shadow-2xs"
                    : "text-foreground/80 hover:bg-muted/70 hover:text-foreground border border-transparent",
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-primary" : "text-muted-foreground",
                  )}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>

        {canSettings &&
          adminCategories.map((cat) => {
            const items = getCategoryItems(cat.key);
            if (items.length === 0) return null;
            return (
              <div key={cat.key} className="space-y-1">
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                  {cat.title}
                </p>
                {items.map((sub) => {
                  const Icon = sub.icon;
                  const isActive = isAdminRoute && activeAdminTab === sub.value;
                  return (
                    <button
                      key={sub.value}
                      type="button"
                      onClick={() => handleOpenSettings(sub.value)}
                      className={cn(
                        "w-full flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-[13px] font-medium transition-colors cursor-pointer text-left min-w-0",
                        isActive
                          ? "bg-primary/15 text-primary font-semibold border border-primary/25 shadow-2xs"
                          : "text-foreground/75 hover:bg-muted/70 hover:text-foreground border border-transparent",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isActive ? "text-primary" : "text-muted-foreground",
                        )}
                      />
                      <span className="truncate">{sub.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
      </nav>

      {/* Footer compacto en columna para evitar desbordamientos */}
      <div className="px-3 py-3 border-t border-border/60 flex flex-col gap-1 shrink-0">
        <Link
          to="/sobre-nosotros"
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors"
        >
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Sobre nosotros</span>
        </Link>
        <Link
          to="/contacto"
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-primary hover:bg-primary/10 transition-colors"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Contacto</span>
        </Link>
      </div>
    </aside>
  );
}
