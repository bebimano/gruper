import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, Clock, Save, Users, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useWorkerInitials } from "@/lib/worker-initials";
import {
  getReportRemindersConfigServer,
  saveReportRemindersConfigServer,
  type ReminderTimeUnit,
  type ReportRemindersConfig,
} from "@/lib/reports.functions";

const UNIT_LABELS: Record<ReminderTimeUnit, string> = {
  seconds: "Segundos",
  minutes: "Minutos",
  hours: "Horas",
};

export function ReportRemindersAdmin() {
  const qc = useQueryClient();
  const fetchConfig = useServerFn(getReportRemindersConfigServer);
  const saveConfig = useServerFn(saveReportRemindersConfigServer);
  const { workerList, isLoading: loadingWorkers } = useWorkerInitials();

  const { data: serverConfig, isLoading } = useQuery({
    queryKey: ["report-reminders-config"],
    queryFn: () => fetchConfig(),
  });

  const [draft, setDraft] = useState<ReportRemindersConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (serverConfig && !draft) {
      setDraft(serverConfig);
    }
  }, [serverConfig, draft]);

  const activeConfig = draft ?? serverConfig;

  const updateRule = (
    idx: 0 | 1 | 2 | 3,
    patch: Partial<{ enabled: boolean; value: number; unit: ReminderTimeUnit }>
  ) => {
    if (!activeConfig) return;
    const nextRules = [...activeConfig.rules] as ReportRemindersConfig["rules"];
    nextRules[idx] = { ...nextRules[idx], ...patch };
    setDraft({ ...activeConfig, rules: nextRules });
  };

  const toggleUser = (userId: string, enabled: boolean) => {
    if (!activeConfig) return;
    // Si estaba en applyToAll, inicializamos la lista explícita con todos menos el desmarcado
    let currentIds = activeConfig.applyToAll
      ? workerList.map((w) => w.id)
      : [...activeConfig.enabledUserIds];

    if (enabled) {
      if (!currentIds.includes(userId)) currentIds.push(userId);
    } else {
      currentIds = currentIds.filter((id) => id !== userId);
    }

    setDraft({
      ...activeConfig,
      applyToAll: false,
      enabledUserIds: currentIds,
    });
  };

  const handleSave = async () => {
    if (!activeConfig) return;
    setSaving(true);
    try {
      const sanitizedRules = activeConfig.rules.map((r) => ({
        enabled: r.enabled,
        value: Math.max(1, Math.round(Number(r.value) || 1)),
        unit: r.unit,
      }));
      await saveConfig({
        data: {
          rules: sanitizedRules,
          applyToAll: activeConfig.applyToAll,
          enabledUserIds: activeConfig.enabledUserIds,
        },
      });
      toast.success("Configuración de avisos de partes guardada");
      qc.invalidateQueries({ queryKey: ["report-reminders-config"] });
    } catch (e: any) {
      toast.error(e?.message || "No se pudo guardar la configuración");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !activeConfig) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        Cargando configuración de avisos…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 4 avisos configurables */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <BellRing className="h-4 w-4 text-primary" />
              Avisos automáticos por partes sin firmar o sin cerrar
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Configura hasta 4 avisos emergentes con el tiempo en segundos, minutos u horas desde que se crea el parte.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {([0, 1, 2, 3] as const).map((idx) => {
            const rule = activeConfig.rules[idx];
            return (
              <div
                key={idx}
                className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                  rule.enabled
                    ? "border-primary/40 bg-primary/5"
                    : "border-border/80 bg-muted/20 opacity-80"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${
                        rule.enabled
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {idx + 1}
                    </div>
                    <div>
                      <span className="text-sm font-bold text-foreground">Aviso {idx + 1}</span>
                      {idx === 0 && (
                        <Badge variant="outline" className="ml-2 text-[10px] px-1.5 py-0">
                          Por defecto: 5 min
                        </Badge>
                      )}
                      {idx === 1 && (
                        <Badge variant="outline" className="ml-2 text-[10px] px-1.5 py-0">
                          Por defecto: 24 h
                        </Badge>
                      )}
                    </div>
                  </div>

                  <Switch
                    checked={rule.enabled}
                    onCheckedChange={(v) => updateRule(idx, { enabled: v })}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 flex-1">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <Input
                      type="number"
                      min={1}
                      max={100000}
                      disabled={!rule.enabled}
                      value={rule.value}
                      onChange={(e) =>
                        updateRule(idx, { value: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="h-9 text-sm font-mono font-bold bg-background"
                    />
                  </div>
                  <select
                    disabled={!rule.enabled}
                    value={rule.unit}
                    onChange={(e) =>
                      updateRule(idx, { unit: e.target.value as ReminderTimeUnit })
                    }
                    className="h-9 rounded-md border border-input bg-background text-foreground px-2.5 text-xs sm:text-sm font-medium focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
                  >
                    <option value="seconds">{UNIT_LABELS.seconds}</option>
                    <option value="minutes">{UNIT_LABELS.minutes}</option>
                    <option value="hours">{UNIT_LABELS.hours}</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selección de usuarios */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <Users className="h-4 w-4 text-primary" />
              ¿Para qué usuarios activar estos avisos?
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Elige si se aplican a todos los trabajadores o solo a los seleccionados.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setDraft({
                  ...activeConfig,
                  applyToAll: false,
                  enabledUserIds: workerList.map((w) => w.id),
                })
              }
              className="h-8 text-xs rounded-lg cursor-pointer"
            >
              Activar todos
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setDraft({
                  ...activeConfig,
                  applyToAll: false,
                  enabledUserIds: [],
                })
              }
              className="h-8 text-xs rounded-lg cursor-pointer"
            >
              Desactivar todos
            </Button>
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl bg-primary/5 border border-primary/25 px-3.5 py-2.5 text-sm cursor-pointer">
          <div>
            <span className="font-semibold text-foreground">Activar automáticamente para todos los técnicos</span>
            <span className="block text-xs text-muted-foreground">
              Incluye también a los nuevos trabajadores que se creen en el futuro
            </span>
          </div>
          <Switch
            checked={activeConfig.applyToAll}
            onCheckedChange={(v) =>
              setDraft({
                ...activeConfig,
                applyToAll: v,
                enabledUserIds: v ? workerList.map((w) => w.id) : activeConfig.enabledUserIds,
              })
            }
          />
        </label>

        {loadingWorkers ? (
          <p className="text-xs text-muted-foreground">Cargando usuarios…</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {workerList.map((w) => {
              const isChecked =
                activeConfig.applyToAll || activeConfig.enabledUserIds.includes(w.id);
              return (
                <label
                  key={w.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                    isChecked
                      ? "border-primary/40 bg-primary/5"
                      : "border-border/70 bg-background hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-mono text-xs font-bold">
                      {w.initials}
                    </span>
                    <span className="font-medium text-foreground truncate">{w.username}</span>
                  </div>
                  <Switch
                    checked={isChecked}
                    onCheckedChange={(v) => toggleUser(w.id, v)}
                  />
                </label>
              );
            })}
          </div>
        )}

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border/60">
          <p className="text-[11px] text-muted-foreground">
            Las notificaciones push (FCM) se envían en alta prioridad incluso con la app cerrada del todo. Endpoint cron:{" "}
            <code className="font-mono text-[10px] bg-muted px-1.5 py-0.5 rounded">/api/public/check-report-reminders</code>
          </p>
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl h-10 px-5 text-sm font-semibold gap-2 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer shrink-0"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{saving ? "Guardando…" : "Guardar configuración"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
