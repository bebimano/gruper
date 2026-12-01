import { useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const CHECK_INTERVAL_MS = 3 * 60 * 1000; // 3 minutos
const MIN_CHECK_GAP_MS = 30 * 1000; // Evita peticiones duplicadas en menos de 30s

/**
 * Extrae una firma única con las rutas de bundles JS/CSS de la página principal.
 * En builds de producción (Vite / TanStack Start), cada despliegue genera hashes nuevos.
 */
function extractBundleSignature(html: string): string {
  const matches = new Set<string>();
  const attrRegex = /(?:src|href)=["']([^"']*\/(?:assets|_build)\/[^"']+\.(?:js|mjs|css)(?:\?[^"']*)?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(html)) !== null) {
    if (m[1]) matches.add(m[1]);
  }
  return Array.from(matches).sort().join("|");
}

async function fetchRootBundleSignature(): Promise<string | null> {
  if (typeof window === "undefined" || typeof navigator !== "undefined" && !navigator.onLine) {
    return null;
  }
  try {
    const res = await fetch(`/?_vcheck=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
        Pragma: "no-cache",
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return null;
    const html = await res.text();
    const sig = extractBundleSignature(html);
    return sig || null;
  } catch {
    return null;
  }
}

export function AppUpdateNotifier() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [reloading, setReloading] = useState(false);

  const baselineRef = useRef<string | null>(null);
  const lastCheckAtRef = useRef<number>(0);
  const checkingRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let cancelled = false;

    const runCheck = async (force = false) => {
      if (cancelled || checkingRef.current) return;
      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < MIN_CHECK_GAP_MS) return;

      checkingRef.current = true;
      lastCheckAtRef.current = now;

      try {
        const sig = await fetchRootBundleSignature();
        if (cancelled || !sig) return;

        if (!baselineRef.current) {
          baselineRef.current = sig;
          return;
        }

        if (sig !== baselineRef.current) {
          setUpdateAvailable(true);
        }
      } finally {
        checkingRef.current = false;
      }
    };

    // Tomar referencia inicial tras arrancar sin bloquear la carga
    const initTimer = window.setTimeout(() => {
      void runCheck(true);
    }, 2500);

    // Comprobación periódica cada 3 minutos
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void runCheck();
      }
    }, CHECK_INTERVAL_MS);

    // Comprobar al volver desde segundo plano / desbloquear el móvil
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void runCheck();
      }
    };
    const handleFocus = () => {
      void runCheck();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleFocus);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleFocus);
    };
  }, []);

  if (!updateAvailable || dismissed) return null;

  const handleReload = async () => {
    setReloading(true);
    try {
      // Limpiar cachés del navegador / WebView si están disponibles
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      // Actualizar service workers si los hubiera
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {
      // Ignorar errores de limpieza de caché y recargar igualmente
    }
    window.location.reload();
  };

  return (
    <aside
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] inset-x-3 z-50 mx-auto max-w-md rounded-2xl border border-primary/35 bg-background/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 print:hidden"
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
            <RefreshCw className={`h-4 w-4 ${reloading ? "animate-spin" : ""}`} />
          </div>
          <p className="text-xs sm:text-sm font-medium text-foreground truncate">
            Hay una nueva versión disponible
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            size="sm"
            onClick={handleReload}
            disabled={reloading}
            className="h-8 rounded-xl px-3 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs cursor-pointer"
          >
            {reloading ? "Actualizando..." : "Actualizar ahora"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDismissed(true)}
            aria-label="Cerrar aviso de actualización"
            className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
