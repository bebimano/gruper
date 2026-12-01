import { useEffect, useRef, useState } from "react";
import { RefreshCw, Sparkles, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const CHECK_INTERVAL_MS = 2 * 60 * 1000; // 2 minutos
const MIN_CHECK_GAP_MS = 25 * 1000; // Evita peticiones repetidas en menos de 25s
const VERSION_STORAGE_KEY = "gruper_last_seen_version";
const JUST_RELOADED_KEY = "gruper_just_reloaded_update";

interface AppUpdateNotifierProps {
  currentCssUrl?: string;
}

type UpdateModalMode = "available" | "updated" | null;

/**
 * Extrae las rutas de bundles JS/CSS de la página principal.
 * En producción (Vite / TanStack Start), cada despliegue genera hashes nuevos.
 */
function extractBundleUrls(html: string): string[] {
  const matches = new Set<string>();
  const attrRegex = /(?:src|href)=["']([^"']*\/(?:assets|_build)\/[^"']+\.(?:js|mjs|css)(?:\?[^"']*)?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(html)) !== null) {
    if (m[1]) matches.add(m[1]);
  }
  return Array.from(matches).sort();
}

async function fetchRootBundles(): Promise<{ signature: string; urls: string[] } | null> {
  if (typeof window === "undefined" || (typeof navigator !== "undefined" && !navigator.onLine)) {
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
    const urls = extractBundleUrls(html);
    if (urls.length === 0) return null;
    return { signature: urls.join("|"), urls };
  } catch {
    return null;
  }
}

/** Envía una notificación real en la barra de estado del móvil (PWA / Android / Navegador). */
async function sendStatusBarNotification(title: string, body: string, tag: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const options: NotificationOptions & { vibrate?: number[] } = {
    body,
    icon: "/favicon.png",
    badge: "/favicon.png",
    tag,
    vibrate: [150, 80, 150],
    data: { link: window.location.pathname || "/" },
  };

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && "showNotification" in reg) {
        await reg.showNotification(title, options);
        return;
      }
    }
  } catch {
    // Fallback a Notification API estándar
  }

  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Algunos WebViews solo permiten ServiceWorkerRegistration.showNotification
  }
}

export function AppUpdateNotifier({ currentCssUrl }: AppUpdateNotifierProps) {
  const [modalMode, setModalMode] = useState<UpdateModalMode>(null);
  const [reloading, setReloading] = useState(false);

  const baselineSigRef = useRef<string | null>(null);
  const lastCheckAtRef = useRef<number>(0);
  const checkingRef = useRef<boolean>(false);
  const notifiedAvailableRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let cancelled = false;

    const triggerAvailable = () => {
      if (notifiedAvailableRef.current) return;
      notifiedAvailableRef.current = true;
      setModalMode("available");
      void sendStatusBarNotification(
        "Nueva versión de Gruper disponible",
        "Hay una actualización lista. Pulsa para actualizar la app.",
        "gruper-update-available"
      );
    };

    const runCheck = async (isInitial = false) => {
      if (cancelled || checkingRef.current) return;
      const now = Date.now();
      if (!isInitial && now - lastCheckAtRef.current < MIN_CHECK_GAP_MS) return;

      checkingRef.current = true;
      lastCheckAtRef.current = now;

      try {
        const result = await fetchRootBundles();
        if (cancelled || !result) return;

        const { signature, urls } = result;

        // Comprobar si la app ya está ejecutando una versión antigua en caché (APK/WebView)
        if (
          currentCssUrl &&
          currentCssUrl.includes("/assets/") &&
          !urls.some((u) => u === currentCssUrl || currentCssUrl.endsWith(u))
        ) {
          baselineSigRef.current = signature;
          triggerAvailable();
          return;
        }

        if (!baselineSigRef.current) {
          baselineSigRef.current = signature;

          // Comprobar si acabamos de abrir la app con una versión nueva respecto a la última vista
          const lastSeen = localStorage.getItem(VERSION_STORAGE_KEY);
          const justReloaded = sessionStorage.getItem(JUST_RELOADED_KEY) === "1";
          if (justReloaded) {
            sessionStorage.removeItem(JUST_RELOADED_KEY);
            localStorage.setItem(VERSION_STORAGE_KEY, signature);
            toast.success("Gruper Remote actualizada a la última versión");
            return;
          }

          if (lastSeen && lastSeen !== signature) {
            localStorage.setItem(VERSION_STORAGE_KEY, signature);
            setModalMode("updated");
            void sendStatusBarNotification(
              "Gruper Remote se ha actualizado",
              "Ya estás usando la última versión de la aplicación.",
              "gruper-app-updated"
            );
          } else {
            localStorage.setItem(VERSION_STORAGE_KEY, signature);
          }
          return;
        }

        // Si ya teníamos referencia y cambió el servidor -> hay nuevo despliegue
        if (signature !== baselineSigRef.current) {
          triggerAvailable();
        }
      } finally {
        checkingRef.current = false;
      }
    };

    const initTimer = window.setTimeout(() => {
      void runCheck(true);
    }, 1500);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void runCheck(false);
      }
    }, CHECK_INTERVAL_MS);

    const handleResume = () => {
      if (document.visibilityState === "visible") {
        void runCheck(false);
      }
    };
    const handleFocus = () => {
      void runCheck(false);
    };

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleFocus);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleFocus);
    };
  }, [currentCssUrl]);

  const handleReload = async () => {
    setReloading(true);
    try {
      sessionStorage.setItem(JUST_RELOADED_KEY, "1");
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {
      // Ignorar errores de caché y recargar igualmente
    }
    window.location.reload();
  };

  return (
    <Dialog open={modalMode !== null} onOpenChange={(open) => !open && setModalMode(null)}>
      <DialogContent className="max-w-sm rounded-2xl p-5 sm:p-6">
        <DialogHeader className="space-y-2.5">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                modalMode === "updated"
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25"
                  : "bg-primary/10 text-primary border-primary/25"
              }`}
            >
              {modalMode === "updated" ? (
                <CheckCircle2 className="h-6 w-6" />
              ) : (
                <Sparkles className="h-6 w-6" />
              )}
            </div>
            <div className="text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                {modalMode === "updated" ? "¡App actualizada!" : "Nueva versión disponible"}
              </DialogTitle>
              <p className="text-[11px] font-medium text-muted-foreground">Gruper Remote</p>
            </div>
          </div>

          <DialogDescription className="text-sm text-muted-foreground pt-1 text-left">
            {modalMode === "updated"
              ? "La aplicación se ha actualizado automáticamente a la última versión disponible."
              : "Hay una nueva actualización lista con mejoras recientes. Pulsa para recargar al instante."}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-2 flex flex-row justify-end gap-2">
          {modalMode === "available" ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalMode(null)}
                disabled={reloading}
                className="rounded-xl"
              >
                Más tarde
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleReload}
                disabled={reloading}
                className="rounded-xl gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reloading ? "animate-spin" : ""}`} />
                <span>{reloading ? "Actualizando..." : "Actualizar ahora"}</span>
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => setModalMode(null)}
              className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-semibold"
            >
              Entendido
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
