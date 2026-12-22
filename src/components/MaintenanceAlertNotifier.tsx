import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Mail, MessageCircle, Package, Loader2 } from "lucide-react";
import { toast } from "sonner";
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
  getActiveCriticalAlertsServer,
  sendCriticalAlertEmailServer,
} from "@/lib/critical-components.functions";
import {
  buildMaintenanceAlertMessage,
  buildWhatsAppUrl,
  computeCriticalStatus,
  formatHoursHMS,
  getItemMaterials,
  type CriticalComponentItem,
} from "@/lib/critical-components";

export function MaintenanceAlertNotifier() {
  const me = useMe();
  const fetchAlerts = useServerFn(getActiveCriticalAlertsServer);
  const sendEmailFn = useServerFn(sendCriticalAlertEmailServer);

  const [activeItem, setActiveItem] = useState<CriticalComponentItem | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const alertsQuery = useQuery({
    queryKey: ["active-critical-alerts", me.data?.id],
    enabled: !!me.data?.id,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 10 * 60 * 1000,
    queryFn: () => fetchAlerts(),
  });

  useEffect(() => {
    const list = alertsQuery.data ?? [];
    if (list.length === 0 || activeItem) return;
    const todayKey = new Date().toISOString().slice(0, 10);

    for (const item of list) {
      const storageKey = `gruper_crit_popup_${item.id}_${todayKey}`;
      let seen = false;
      try {
        seen = localStorage.getItem(storageKey) === "1";
      } catch {}
      if (!seen) {
        try {
          localStorage.setItem(storageKey, "1");
        } catch {}
        setActiveItem(item);
        return;
      }
    }
  }, [alertsQuery.data, activeItem]);

  if (!activeItem) return null;

  const st = computeCriticalStatus(activeItem);
  const msg = buildMaintenanceAlertMessage(activeItem);

  const handleSendEmail = async () => {
    setSendingEmail(true);
    try {
      const res = await sendEmailFn({ data: { id: activeItem.id } });
      toast.success(`Aviso enviado por correo a ${res.to.join(", ")}`);
    } catch (e: any) {
      toast.error(e?.message || "No se pudo enviar el correo");
    } finally {
      setSendingEmail(false);
    }
  };

  const handleWhatsApp = () => {
    window.open(
      buildWhatsAppUrl(activeItem.whatsappPhone, msg),
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <Dialog open={true} onOpenChange={(open) => !open && setActiveItem(null)}>
      <DialogContent className="max-w-md rounded-2xl p-5 sm:p-6">
        <DialogHeader className="space-y-2.5">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                st.isOverdue
                  ? "bg-destructive/15 text-destructive border-destructive/30"
                  : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
              }`}
            >
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                {st.isOverdue
                  ? "Mantenimiento crítico vencido"
                  : "Aviso de mantenimiento preventivo"}
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                {activeItem.clientName || "Cliente"}{activeItem.machineName ? ` · ${activeItem.machineName}` : ""}
              </p>
            </div>
          </div>

          <DialogDescription asChild>
            <div className="space-y-3 pt-1 text-left text-sm text-foreground">
              <p className="leading-snug">{msg}</p>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-muted-foreground font-mono">
                  <span>Uso: {formatHoursHMS(st.hoursUsed)} / {formatHoursHMS(activeItem.lifespanHours)}</span>
                  <span className="font-bold">{st.percentUsed}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full ${
                      st.isOverdue ? "bg-destructive" : "bg-amber-500"
                    }`}
                    style={{ width: `${st.percentUsed}%` }}
                  />
                </div>
              </div>

              {getItemMaterials(activeItem).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {getItemMaterials(activeItem).map((m, idx) => (
                    <Badge
                      key={idx}
                      variant="outline"
                      className="text-[11px] gap-1 bg-primary/5 border-primary/25 text-primary"
                    >
                      <Package className="h-3 w-3" />
                      {m.qty && m.qty !== "1" ? `${m.qty}x ` : ""}
                      {[m.code, m.name].filter(Boolean).join(" — ")}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>

        <DialogFooter className="mt-2 flex flex-wrap justify-end gap-2">
          {activeItem.notifyEmail && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sendingEmail}
              onClick={handleSendEmail}
              className="rounded-xl gap-1.5 cursor-pointer"
            >
              {sendingEmail ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Mail className="h-3.5 w-3.5 text-primary" />
              )}
              Correo
            </Button>
          )}
          {activeItem.notifyWhatsapp && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleWhatsApp}
              className="rounded-xl gap-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => setActiveItem(null)}
            className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-semibold cursor-pointer"
          >
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
