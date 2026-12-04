import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Maximize2, Monitor } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SettingsDropdown } from "@/components/SettingsDropdown";

export const Route = createFileRoute("/_authenticated/maquina/$id")({
  head: () => ({
    meta: [
      { title: "Pantalla remota — Gruper Remote" },
      { name: "description", content: "Visualización remota de tu máquina Gruper." },
      { property: "og:title", content: "Pantalla remota — Gruper Remote" },
      { property: "og:description", content: "Visualización remota de tu máquina Gruper." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Viewer,
});

async function lockLandscape() {
  try {
    const orientation = (window.screen as any)?.orientation;
    if (orientation?.lock) {
      await orientation.lock("landscape");
    }
  } catch {
    // Algunos navegadores (ej. iOS Safari o sin pantalla completa) ignoran orientation.lock
  }
}

function unlockOrientation() {
  try {
    const orientation = (window.screen as any)?.orientation;
    if (orientation?.unlock) {
      orientation.unlock();
    }
  } catch {}
}

// Abre la máquina en visor nativo a pantalla completa sin salir de la app
async function openNative(url: string, onClose?: () => void) {
  await lockLandscape();
  try {
    const { InAppBrowser, DefaultWebViewOptions } = await import("@capacitor/inappbrowser");
    if (onClose) {
      try {
        await InAppBrowser.addListener("browserClosed", () => {
          unlockOrientation();
          onClose();
        });
      } catch {}
    }
    await InAppBrowser.openInWebView({
      url,
      options: {
        ...DefaultWebViewOptions,
        showURL: false,
        showToolbar: true,
        closeButtonText: "Volver",
      },
    });
    unlockOrientation();
    // Al cerrarse el visor en webview
    if (onClose) onClose();
  } catch (err) {
    unlockOrientation();
    console.error("Error al abrir visor nativo:", err);
  }
}

async function logOpen(machineId: string) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from("machine_opens").insert({ machine_id: machineId, user_id: data.user.id });
  window.__lovableEvents?.track?.("project.machine_opened", { machine_id: machineId });
}

function Viewer() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const [native, setNative] = useState(false);
  const opened = useRef(false);
  const q = useQuery({
    queryKey: ["machine", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("machines").select("name, url").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => { setNative(Capacitor.isNativePlatform()); }, []);
  const logged = useRef(false);
  useEffect(() => {
    if (q.data && !logged.current) { logged.current = true; void logOpen(id); }
  }, [q.data, id]);

  const returnToMachines = () => {
    navigate({ to: "/maquinas" });
  };

  useEffect(() => {
    if (native && q.data?.url && !opened.current) {
      opened.current = true;
      void openNative(q.data.url, returnToMachines);
    }
  }, [native, q.data?.url]);

  // En visor web, intentar bloquear automáticamente en horizontal (Landscape) y liberar al salir
  useEffect(() => {
    if (!native && q.data?.url) {
      void lockLandscape();
      return () => {
        unlockOrientation();
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      };
    }
    return undefined;
  }, [native, q.data?.url]);

  const enterLandscapeFullscreen = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {}
    await lockLandscape();
  };

  // Si el usuario regresa al foco de la app tras cerrar el VNC, volver a máquinas automáticamente
  useEffect(() => {
    const handleFocus = () => {
      if (opened.current) {
        navigate({ to: "/maquinas" });
      }
    };
    window.addEventListener("focus", handleFocus);
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && opened.current) {
        navigate({ to: "/maquinas" });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [navigate]);

  const openOutside = () => {
    if (!q.data) return;
    if (native) void openNative(q.data.url, returnToMachines);
    else window.open(q.data.url, "_blank", "noopener");
  };

  return (
    <div className="fixed inset-0 flex flex-col bg-background">
      <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border/60 bg-card/60 backdrop-blur-md safe-top">
        <Link
          to="/maquinas"
          aria-label="Volver a máquinas"
          className="inline-flex items-center gap-2 rounded-xl border border-border/80 bg-background px-3 py-1.5 text-xs sm:text-sm font-semibold text-foreground/90 shadow-2xs transition-all hover:bg-muted hover:border-primary/50 hover:text-primary active:scale-95"
        >
          <ArrowLeft className="h-4 w-4 text-primary" />
          <span>Máquinas</span>
        </Link>
        <span className="flex-1 truncate text-center text-sm sm:text-base font-bold text-foreground">
          {q.data?.name ?? ""}
        </span>
        <div className="flex items-center gap-1.5">
          <SettingsDropdown />
          <button
            onClick={openOutside}
            aria-label="Abrir a pantalla completa"
            title="Abrir a pantalla completa"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border/80 bg-background text-foreground/80 shadow-2xs transition-all hover:bg-muted hover:border-primary/50 hover:text-primary active:scale-95"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
        </div>
      </header>

      {q.isLoading ? (
        <div className="m-auto flex flex-col items-center gap-3 px-6 text-center">
          <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary animate-pulse">
            <Monitor className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">Conectando con la máquina…</p>
        </div>
      ) : !q.data ? (
        <div className="m-auto flex flex-col items-center gap-3 px-6 text-center">
          <p className="text-sm font-medium text-muted-foreground">Máquina no disponible</p>
          <Button variant="outline" size="sm" asChild className="rounded-xl">
            <Link to="/maquinas">
              <ArrowLeft className="h-4 w-4 mr-1.5 text-primary" /> Volver a máquinas
            </Link>
          </Button>
        </div>
      ) : !native ? (
        <div className="fixed inset-0 z-30 bg-black flex flex-col">
          {/* Botón flotante sutil para volver atrás */}
          <Link
            to="/maquinas"
            aria-label="Volver a máquinas"
            className="fixed top-3 left-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/75 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-foreground shadow-lg transition-all hover:bg-background/95 hover:text-primary active:scale-95 safe-top"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-primary" />
            <span>Volver</span>
          </Link>

          {/* Controles flotantes sutiles (pantalla completa horizontal y abrir fuera) */}
          <div className="fixed top-3 right-3 z-50 flex items-center gap-1.5 safe-top">
            <button
              type="button"
              onClick={enterLandscapeFullscreen}
              aria-label="Pantalla completa horizontal"
              title="Pantalla completa horizontal"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-background/75 backdrop-blur-md text-foreground/85 shadow-lg transition-all hover:bg-background/95 hover:text-primary active:scale-95 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={openOutside}
              aria-label="Abrir en nueva pestaña"
              title="Abrir en nueva pestaña"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/60 bg-background/75 backdrop-blur-md text-foreground/85 shadow-lg transition-all hover:bg-background/95 hover:text-primary active:scale-95 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>

          <iframe
            src={q.data.url}
            title={q.data.name || "Visor de máquina"}
            className="w-full h-full flex-1 border-0 bg-white"
            allow="fullscreen"
            allowFullScreen
          />
        </div>
      ) : (
        <div className="m-auto flex flex-col items-center gap-3 px-6 text-center max-w-sm">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-inner animate-pulse">
            <Monitor className="h-7 w-7" />
          </div>
          <p className="font-bold text-foreground text-base sm:text-lg">
            {opened.current ? "Volviendo a máquinas…" : "Conectando con la máquina…"}
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {opened.current
              ? "Sesión de pantalla remota cerrada."
              : "Iniciando visor remoto seguro de Gruper."}
          </p>
          <Button
            variant="outline"
            size="sm"
            asChild
            className="mt-3 rounded-xl border-border/80 px-4 py-2 text-xs font-semibold gap-1.5 shadow-2xs hover:bg-muted active:scale-95 transition-all"
          >
            <Link to="/maquinas">
              <ArrowLeft className="h-3.5 w-3.5 text-primary" /> Volver a máquinas
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
