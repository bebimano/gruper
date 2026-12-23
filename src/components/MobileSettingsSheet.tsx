import { useNavigate, useRouterState } from "@tanstack/react-router";
import { X, Sparkles, ArrowRight } from "lucide-react";
import { useMe } from "@/lib/useRole";
import { SETTINGS_SUBMENUS } from "@/components/SettingsDropdown";
import { cn } from "@/lib/utils";

interface MobileSettingsSheetProps {
  open: boolean;
  onClose: () => void;
}

export function MobileSettingsSheet({ open, onClose }: MobileSettingsSheetProps) {
  const me = useMe();
  const navigate = useNavigate();
  const currentPath = useRouterState({ select: (s) => s.location.pathname });
  const currentSearch = useRouterState({
    select: (s) => s.location.search as { tab?: string } | undefined,
  });

  if (!open) return null;

  const isAdmin = !!me.data?.isAdmin;
  const canStock = !!me.data?.canStock;
  const canCreateClients = !!me.data?.canCreateClients;

  const categories: Array<{
    key: "equipos" | "partes" | "sistema";
    title: string;
  }> = [
    { key: "equipos", title: "Equipos y Clientes" },
    { key: "partes", title: "Partes y Operaciones" },
    { key: "sistema", title: "Sistema y Avisos" },
  ];

  const handleSelect = (tab: string) => {
    onClose();
    void navigate({ to: "/admin", search: { tab } });
  };

  return (
    <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
      {/* Fondo semitransparente */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs animate-in fade-in-0 duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Hoja deslizable desde abajo */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menú de ajustes"
        className="relative z-10 w-full max-h-[82vh] rounded-t-3xl border-t border-border bg-card text-foreground shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-250 safe-bottom"
      >
        {/* Tirador superior */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="h-1 w-10 rounded-full bg-muted-foreground/30" />
        </div>

        {/* Cabecera */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-border/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground leading-tight">
                Ajustes y administración
              </h2>
              <p className="text-[11px] text-muted-foreground leading-tight">
                Selecciona una sección
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ajustes"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenido scrollable */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {categories.map((cat) => {
            const items = SETTINGS_SUBMENUS.filter((s) => {
              if (s.category !== cat.key) return false;
              if (isAdmin) return true;
              if (s.value === "stock" && canStock) return true;
              if (s.value === "clients" && canCreateClients) return true;
              return false;
            });
            if (items.length === 0) return null;

            return (
              <div key={cat.key} className="space-y-1.5">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {cat.title}
                </p>
                <div className="grid grid-cols-1 gap-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isSelected =
                      currentPath === "/admin" &&
                      (currentSearch?.tab ?? "machines") === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => handleSelect(item.value)}
                        className={cn(
                          "w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-colors cursor-pointer",
                          isSelected
                            ? "bg-primary/15 text-primary border border-primary/25"
                            : "bg-muted/35 hover:bg-muted/70 text-foreground border border-transparent",
                        )}
                      >
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                            isSelected
                              ? "bg-primary text-primary-foreground"
                              : "bg-background/80 text-primary border border-border/60",
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="block text-sm font-semibold leading-tight truncate">
                            {item.label}
                          </span>
                          <span className="block text-[11px] text-muted-foreground leading-tight truncate mt-0.5">
                            {item.description}
                          </span>
                        </div>
                        <ArrowRight className="h-4 w-4 text-muted-foreground/70 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
