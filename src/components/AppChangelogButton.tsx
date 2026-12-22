import { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, Palette, Wrench, MonitorSmartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const LATEST_CHANGELOG_ID = "2026-12-22";
const SEEN_KEY = "gruper_changelog_seen_version";

type ChangeType = "Nuevo" | "Mejorado" | "Diseño";

interface ChangeItem {
  type: ChangeType;
  title: string;
  description: string;
}

interface ChangeGroup {
  category: string;
  icon: typeof Sparkles;
  items: ChangeItem[];
}

const CHANGELOG_GROUPS: ChangeGroup[] = [
  {
    category: "Diseño y navegación",
    icon: Palette,
    items: [
      {
        type: "Nuevo",
        title: "Modo oscuro automático",
        description: "Detecta el modo oscuro del móvil y adapta toda la app, textos, logo y firma.",
      },
      {
        type: "Diseño",
        title: "Menú principal renovado",
        description: "Todos los botones con el mismo tamaño, orden y estilo moderno.",
      },
      {
        type: "Mejorado",
        title: "Menú de ajustes rápido",
        description: "Acceso directo entre secciones sin tener que ir atrás.",
      },
    ],
  },
  {
    category: "Máquinas y avisos",
    icon: MonitorSmartphone,
    items: [
      {
        type: "Nuevo",
        title: "Historial de partes por máquina",
        description: "Consulta las intervenciones firmadas del año desde cada máquina.",
      },
      {
        type: "Nuevo",
        title: "Datos de máquinas en vivo",
        description: "Visualización de telemetría y estado de tus equipos en tiempo real.",
      },
      {
        type: "Mejorado",
        title: "Visor en formato horizontal",
        description: "Las pantallas remotas se abren en apaisado con botón sutil para volver.",
      },
      {
        type: "Mejorado",
        title: "Avisos en móvil y actualización automática",
        description: "Notificación emergente y en barra de estado cuando hay nueva versión.",
      },
    ],
  },
  {
    category: "Partes de trabajo y taller",
    icon: Wrench,
    items: [
      {
        type: "Nuevo",
        title: "Control de vida útil de componentes críticos",
        description: "Horómetro en partes, cuenta atrás de horas y avisos por pop-up, correo y WhatsApp.",
      },
      {
        type: "Mejorado",
        title: "Historial de revisiones en componentes",
        description: "Las nuevas horas, pureza o presiones se apilan con fecha debajo de las anteriores.",
      },
      {
        type: "Nuevo",
        title: "Carpeta de componentes por cliente",
        description: "Guarda automáticamente concentradores, bombas, ozono o venturi con sus N/S y horas.",
      },
      {
        type: "Nuevo",
        title: "Modo offline completo en partes",
        description: "Abre, crea y guarda partes sin internet; al volver la conexión se envían solos.",
      },
      {
        type: "Nuevo",
        title: "Dos trabajadores por parte",
        description: "Añade un 2º técnico con sus horarios completos sin kilómetros de coche.",
      },
      {
        type: "Nuevo",
        title: "Detección inteligente al escribir",
        description: "Autocompleta nº de serie, horas y propiedad al detectar palabras clave en trabajos.",
      },
      {
        type: "Nuevo",
        title: "Avisos por partes sin firmar o cerrar",
        description: "Aviso emergente configurable por usuario si un parte queda pendiente.",
      },
      {
        type: "Nuevo",
        title: "Autoguardado automático",
        description: "Al indicar el cliente, el parte se guarda solo sin perder cambios.",
      },
      {
        type: "Nuevo",
        title: "Partes de taller simplificados",
        description: "Solo horas de trabajo, sin desplazamientos ni vehículo obligatorio.",
      },
      {
        type: "Nuevo",
        title: "Varias máquinas por parte",
        description: "Añade múltiples equipos y números de serie en un mismo parte.",
      },
      {
        type: "Mejorado",
        title: "Fotos desde cámara o galería",
        description: "Sube varias imágenes desde el móvil o tómalas al instante.",
      },
      {
        type: "Diseño",
        title: "PDF oficial actualizado",
        description: "Diseño más limpio con logotipo centrado y resumen de horas.",
      },
    ],
  },
];

function badgeStyle(type: ChangeType): string {
  if (type === "Nuevo") {
    return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25";
  }
  if (type === "Diseño") {
    return "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25";
  }
  return "bg-primary/10 text-primary border-primary/25";
}

export function AppChangelogButton() {
  const [open, setOpen] = useState(false);
  const [hasUnseen, setHasUnseen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const seen = localStorage.getItem(SEEN_KEY);
    if (seen !== LATEST_CHANGELOG_ID) {
      setHasUnseen(true);
    }
  }, []);

  const handleOpen = () => {
    setOpen(true);
    setHasUnseen(false);
    try {
      localStorage.setItem(SEEN_KEY, LATEST_CHANGELOG_ID);
    } catch {}
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={handleOpen}
        aria-label="Ver novedades de la aplicación"
        className="relative rounded-xl border border-border/80 bg-card h-9 sm:h-10 px-2.5 sm:px-3.5 text-xs sm:text-sm font-semibold shadow-2xs hover:border-primary/50 hover:text-primary hover:bg-muted/60 active:scale-95 transition-all cursor-pointer gap-1.5"
      >
        <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
        <span className="hidden xs:inline sm:inline">Novedades</span>
        {hasUnseen && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background"
          />
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg max-h-[84vh] flex flex-col p-0 overflow-hidden rounded-2xl">
          <DialogHeader className="p-5 pb-3.5 border-b border-border/70 bg-card">
            <div className="flex items-center gap-3 pr-6">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
                  Novedades de Gruper Remote
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Resumen de las últimas mejoras y funciones añadidas
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-muted/20">
            {CHANGELOG_GROUPS.map((group) => {
              const Icon = group.icon;
              return (
                <div key={group.category} className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 px-0.5">
                    <Icon className="h-3.5 w-3.5 text-primary" />
                    {group.category}
                  </h3>
                  <div className="rounded-xl border border-border/80 bg-card divide-y divide-border/60 shadow-2xs overflow-hidden">
                    {group.items.map((item) => (
                      <div key={item.title} className="p-3 flex items-start gap-2.5">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-bold px-1.5 py-0 h-5 shrink-0 mt-0.5 ${badgeStyle(item.type)}`}
                        >
                          {item.type}
                        </Badge>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-foreground leading-snug">
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-3.5 border-t border-border/70 bg-card flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Actualizado · 22/12/2026
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => setOpen(false)}
              className="rounded-xl h-8 px-4 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              Cerrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
