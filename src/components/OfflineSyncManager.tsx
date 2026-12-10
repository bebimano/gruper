import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { WifiOff, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { buildReportPdf } from "@/lib/report-pdf";
import { sendReportEmail } from "@/lib/report-email.functions";
import { notifyEvent } from "@/lib/notify.functions";
import { getNextReportNumberServer } from "@/lib/reports.functions";
import { formatReportNumber } from "@/lib/worker-initials";
import {
  getOfflineReports,
  removeOfflineReport,
  upsertOfflineReport,
} from "@/lib/offline-reports";

async function checkRealConnectivity(): Promise<boolean> {
  if (typeof window === "undefined") return true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`/manifest.json?_ping=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function OfflineSyncManager() {
  const qc = useQueryClient();
  const sendFn = useServerFn(sendReportEmail);
  const notifyFn = useServerFn(notifyEvent);
  const getNextNumFn = useServerFn(getNextReportNumberServer);

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncing, setSyncing] = useState<boolean>(false);
  const syncingRef = useRef<boolean>(false);

  const refreshQueueCount = () => {
    const pending = getOfflineReports().filter((x) => x.pendingSync || x.pendingEmail);
    setPendingCount(pending.length);
  };

  const syncAll = async () => {
    if (syncingRef.current) return;

    const queue = getOfflineReports().filter((x) => x.pendingSync || x.pendingEmail);
    if (queue.length === 0) return;

    const reachable = await checkRealConnectivity();
    setIsOnline(reachable);
    if (!reachable) return;

    syncingRef.current = true;
    setSyncing(true);

    let syncedOk = 0;
    let emailedOk = 0;

    try {
      for (const item of queue) {
        if (typeof navigator !== "undefined" && !navigator.onLine) break;
        try {
          let savedId = item.remoteId;
          let rawNum: number | string | null = null;

          if (item.pendingSync || !savedId) {
            const payload = item.report as unknown as NonNullable<Json>;
            if (!savedId) {
              let userNumber: number | undefined;
              try {
                const numRes = await getNextNumFn();
                userNumber = numRes.nextNumber;
              } catch {}

              const res = await supabase
                .from("work_reports")
                .insert({
                  data: payload,
                  closed: item.closed,
                  ...(userNumber !== undefined ? { user_number: userNumber } : {}),
                })
                .select("id, number, user_number")
                .single();
              if (res.error) throw res.error;
              savedId = res.data.id;
              rawNum = res.data.user_number ?? res.data.number;
              notifyFn({ data: { event: "new_report", id: savedId } }).catch(() => {});
            } else {
              const res = await supabase
                .from("work_reports")
                .update({
                  data: payload,
                  closed: item.closed,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", savedId)
                .select("id, number, user_number")
                .single();
              if (res.error) throw res.error;
              rawNum = res.data.user_number ?? res.data.number;
            }
            syncedOk += 1;
          } else {
            // Ya estaba sincronizado, solo falta enviar correo; leer su número
            const { data: existingRow } = await supabase
              .from("work_reports")
              .select("number, user_number")
              .eq("id", savedId)
              .maybeSingle();
            rawNum = existingRow?.user_number ?? existingRow?.number ?? null;
          }

          if (item.pendingEmail && savedId) {
            // Actualizar el registro local con remoteId por si falla el email y hay que reintentar solo el envío
            upsertOfflineReport({
              ...item,
              remoteId: savedId,
              pendingSync: false,
            });
            const formattedNum =
              rawNum !== null
                ? formatReportNumber(item.creatorInitials, item.createdAt, rawNum)
                : "";
            const pdf = await buildReportPdf(item.report, formattedNum, item.creatorName);
            await sendFn({ data: { id: savedId, pdf } });
            emailedOk += 1;
          }

          removeOfflineReport(item.localId);
          qc.invalidateQueries({ queryKey: ["work-reports"] });
          if (savedId) qc.invalidateQueries({ queryKey: ["work-report", savedId] });
        } catch (err) {
          console.warn("Reintento pendiente para parte offline:", item.localId, err);
        }
      }

      if (emailedOk > 0) {
        toast.success(
          emailedOk === 1
            ? "Conexión recuperada: 1 parte sincronizado y enviado por correo"
            : `Conexión recuperada: ${emailedOk} partes sincronizados y enviados`
        );
      } else if (syncedOk > 0) {
        toast.success(
          syncedOk === 1
            ? "Conexión recuperada: 1 parte guardado en el servidor"
            : `Conexión recuperada: ${syncedOk} partes guardados en el servidor`
        );
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      refreshQueueCount();
    }
  };

  useEffect(() => {
    refreshQueueCount();
    void checkRealConnectivity().then((ok) => {
      setIsOnline(ok);
      if (ok) void syncAll();
    });

    const handleOnline = () => {
      setIsOnline(true);
      void syncAll();
    };
    const handleOffline = async () => {
      // Comprobar con una petición real antes de marcar offline (navigator.onLine falla en algunos WebViews)
      const ok = await checkRealConnectivity();
      setIsOnline(ok);
    };
    const handleQueueUpdate = () => {
      refreshQueueCount();
      void syncAll();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("gruper:offline-queue-updated", handleQueueUpdate);

    const interval = window.setInterval(async () => {
      const ok = await checkRealConnectivity();
      setIsOnline(ok);
      if (ok) void syncAll();
    }, 30_000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("gruper:offline-queue-updated", handleQueueUpdate);
      window.clearInterval(interval);
    };
  }, []);

  if (isOnline && !syncing && pendingCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 z-40 inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/95 backdrop-blur-md px-3 py-1.5 text-xs font-semibold shadow-lg print:hidden"
    >
      {!isOnline ? (
        <>
          <WifiOff className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          <span className="text-foreground">
            Sin conexión{pendingCount > 0 ? ` · ${pendingCount} pendiente${pendingCount > 1 ? "s" : ""}` : " · Modo offline"}
          </span>
        </>
      ) : (
        <>
          <RefreshCw className={`h-3.5 w-3.5 text-primary shrink-0 ${syncing ? "animate-spin" : ""}`} />
          <span className="text-foreground">
            {syncing
              ? `Sincronizando ${pendingCount} parte${pendingCount > 1 ? "s" : ""}…`
              : `${pendingCount} parte${pendingCount > 1 ? "s" : ""} pendiente${pendingCount > 1 ? "s" : ""}`}
          </span>
        </>
      )}
    </div>
  );
}
