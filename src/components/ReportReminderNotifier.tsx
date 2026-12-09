import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Clock, FileText, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMe } from "@/lib/useRole";
import {
  getMyPendingUnsignedReportsServer,
  getReportRemindersConfigServer,
  checkPendingRemindersPushServer,
  type ReminderTimeUnit,
} from "@/lib/reports.functions";
import { formatReportNumber, useWorkerInitials } from "@/lib/worker-initials";

interface ActiveReminder {
  reportId: string;
  reportNumberLabel: string;
  cliente: string;
  tipo: "trabajo" | "taller";
  hasSignature: boolean;
  closed: boolean;
  elapsedLabel: string;
  ruleLabel: string;
  storageKey: string;
}

function toMs(value: number, unit: ReminderTimeUnit): number {
  if (unit === "seconds") return value * 1000;
  if (unit === "minutes") return value * 60 * 1000;
  return value * 60 * 60 * 1000;
}

function formatElapsed(ms: number): string {
  const sec = Math.max(1, Math.floor(ms / 1000));
  if (sec < 60) return `${sec} seg`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${h} h ${remMin} min` : `${h} h`;
}

function formatRuleTime(value: number, unit: ReminderTimeUnit): string {
  if (unit === "seconds") return `${value} seg`;
  if (unit === "minutes") return `${value} min`;
  return `${value} h`;
}

async function sendMobileNotification(title: string, body: string, link: string, tag: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const opts: NotificationOptions = {
    body,
    icon: "/favicon.png",
    badge: "/favicon.png",
    tag,
    data: { link },
  };

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && "showNotification" in reg) {
        await reg.showNotification(title, opts);
        return;
      }
    }
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Ignorar en entornos sin soporte
  }
}

export function ReportReminderNotifier() {
  const me = useMe();
  const navigate = useNavigate();
  const { getInitials } = useWorkerInitials();
  const fetchConfig = useServerFn(getReportRemindersConfigServer);
  const fetchPending = useServerFn(getMyPendingUnsignedReportsServer);
  const dispatchPushFn = useServerFn(checkPendingRemindersPushServer);

  const [activeReminder, setActiveReminder] = useState<ActiveReminder | null>(null);

  const userId = me.data?.id;
  const canReports = !!me.data?.canReports;

  // Cualquier usuario activo dispara el comprobador push en servidor para avisar a móviles con la app cerrada
  useEffect(() => {
    if (!userId) return;
    const run = () => {
      if (document.visibilityState === "visible") {
        void dispatchPushFn().catch(() => {});
      }
    };
    const init = window.setTimeout(run, 8000);
    const interval = window.setInterval(run, 120_000);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(interval);
    };
  }, [userId]);

  const configQuery = useQuery({
    queryKey: ["report-reminders-config"],
    enabled: !!userId && canReports,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    queryFn: () => fetchConfig(),
  });

  const isUserEnabled =
    !!userId &&
    !!configQuery.data &&
    (configQuery.data.applyToAll || configQuery.data.enabledUserIds.includes(userId));

  const pendingQuery = useQuery({
    queryKey: ["my-pending-unsigned-reports", userId],
    enabled: !!userId && canReports && isUserEnabled,
    staleTime: 45 * 1000,
    refetchInterval: 60 * 1000,
    queryFn: () => fetchPending(),
  });

  useEffect(() => {
    if (!userId || !isUserEnabled || !configQuery.data || !pendingQuery.data) return;

    const evaluate = () => {
      if (activeReminder) return;
      const now = Date.now();
      const rules = configQuery.data!.rules;
      const reports = pendingQuery.data!;

      for (const rep of reports) {
        if (rep.closed && rep.hasSignature) continue;
        const createdMs = new Date(rep.created_at).getTime();
        if (isNaN(createdMs)) continue;
        const elapsedMs = now - createdMs;
        if (elapsedMs < 0) continue;

        // Comprobar las reglas activas de mayor a menor umbral para mostrar el aviso más relevante
        const triggered = rules
          .map((rule, idx) => ({ rule, idx, threshold: toMs(rule.value, rule.unit) }))
          .filter((item) => item.rule.enabled && elapsedMs >= item.threshold)
          .sort((a, b) => b.threshold - a.threshold);

        for (const item of triggered) {
          const storageKey = `gruper_rep_rem_${rep.id}_${item.idx}_${item.rule.value}${item.rule.unit}`;
          let alreadyShown = false;
          try {
            alreadyShown = localStorage.getItem(storageKey) === "1";
          } catch {}
          if (alreadyShown) continue;

          try {
            localStorage.setItem(storageKey, "1");
          } catch {}

          const initials = getInitials(userId, me.data?.username);
          const rawNum = rep.user_number ?? rep.number;
          const formatted = formatReportNumber(initials, rep.created_at, rawNum);
          const numLabel = formatted || String(rawNum);
          const elapsedLabel = formatElapsed(elapsedMs);
          const ruleLabel = formatRuleTime(item.rule.value, item.rule.unit);

          setActiveReminder({
            reportId: rep.id,
            reportNumberLabel: numLabel,
            cliente: rep.cliente,
            tipo: rep.tipo,
            hasSignature: rep.hasSignature,
            closed: rep.closed,
            elapsedLabel,
            ruleLabel,
            storageKey,
          });

          void sendMobileNotification(
            `Parte Nº ${numLabel} pendiente`,
            `${rep.cliente} · Lleva ${elapsedLabel} sin ${!rep.hasSignature ? "firmar" : "cerrar"}.`,
            `/parte/${rep.id}`,
            storageKey
          );
          return;
        }
      }
    };

    evaluate();
    const interval = window.setInterval(evaluate, 5000);
    return () => window.clearInterval(interval);
  }, [
    userId,
    isUserEnabled,
    configQuery.data,
    pendingQuery.data,
    activeReminder,
    getInitials,
    me.data?.username,
  ]);

  if (!activeReminder) return null;

  const dismiss = () => setActiveReminder(null);

  const openReport = () => {
    const targetId = activeReminder.reportId;
    setActiveReminder(null);
    navigate({ to: "/parte/$id", params: { id: targetId } });
  };

  return (
    <Dialog open={true} onOpenChange={(open) => !open && dismiss()}>
      <DialogContent className="max-w-sm rounded-2xl p-5 sm:p-6">
        <DialogHeader className="space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                Parte pendiente de firma / cierre
              </DialogTitle>
              <p className="text-xs font-mono font-semibold text-primary">
                Parte Nº {activeReminder.reportNumberLabel}
              </p>
            </div>
          </div>

          <DialogDescription asChild>
            <div className="space-y-2.5 pt-1 text-left text-sm text-muted-foreground">
              <p>
                El {activeReminder.tipo === "taller" ? "parte de taller" : "parte de trabajo"} de{" "}
                <strong className="text-foreground">{activeReminder.cliente}</strong> lleva{" "}
                <strong className="text-foreground">{activeReminder.elapsedLabel}</strong> abierto
                (aviso configurado a los {activeReminder.ruleLabel}).
              </p>
              <div className="flex flex-wrap gap-1.5">
                {!activeReminder.hasSignature && (
                  <Badge variant="outline" className="text-[11px] border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10">
                    Sin firmar
                  </Badge>
                )}
                {!activeReminder.closed && (
                  <Badge variant="outline" className="text-[11px] border-primary/40 text-primary bg-primary/10">
                    <Clock className="h-3 w-3 mr-1" /> Sin cerrar
                  </Badge>
                )}
              </div>
            </div>
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-2 flex flex-row justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={dismiss}
            className="rounded-xl cursor-pointer"
          >
            Entendido
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openReport}
            className="rounded-xl gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 font-semibold cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Ir al parte</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
