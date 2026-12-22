import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Gauge,
  Plus,
  Trash2,
  Save,
  Mail,
  MessageCircle,
  Bell,
  RotateCcw,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Package,
  Users,
  Play,
  Pause,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { MaterialPicker } from "@/components/MaterialPicker";
import { useReportContacts } from "@/components/ReportContactsAdmin";
import {
  getCriticalComponentsServer,
  saveCriticalComponentsServer,
  sendCriticalAlertEmailServer,
  listAllPortalUsersServer,
  controlCriticalTimerServer,
} from "@/lib/critical-components.functions";
import {
  buildMaintenanceAlertMessage,
  buildWhatsAppUrl,
  computeCriticalStatus,
  CRITICAL_COMPONENT_PRESETS,
  formatHoursHMS,
  getItemMaterials,
  type CriticalComponentItem,
  type CriticalMaterialItem,
} from "@/lib/critical-components";

export function CriticalComponentsAdmin() {
  const qc = useQueryClient();
  const contacts = useReportContacts();
  const fetchItems = useServerFn(getCriticalComponentsServer);
  const saveItems = useServerFn(saveCriticalComponentsServer);
  const sendEmailFn = useServerFn(sendCriticalAlertEmailServer);
  const fetchPortalUsers = useServerFn(listAllPortalUsersServer);
  const controlTimerFn = useServerFn(controlCriticalTimerServer);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [timerBusyId, setTimerBusyId] = useState<string | null>(null);

  const { data: serverItems, isLoading } = useQuery({
    queryKey: ["critical-components"],
    queryFn: () => fetchItems(),
  });

  const portalUsersQuery = useQuery({
    queryKey: ["all-portal-users"],
    staleTime: 5 * 60 * 1000,
    queryFn: () => fetchPortalUsers(),
  });
  const portalUsers = portalUsersQuery.data ?? [];

  const [draft, setDraft] = useState<CriticalComponentItem[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [filterClient, setFilterClient] = useState<string>("all");

  useEffect(() => {
    if (serverItems && !draft) {
      setDraft(serverItems);
    }
  }, [serverItems, draft]);

  const items = draft ?? serverItems ?? [];
  const hasAnyRunningTimer = items.some((x) => x.timerRunning);

  useEffect(() => {
    if (!hasAnyRunningTimer) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [hasAnyRunningTimer]);

  const handleTimerAction = async (
    item: CriticalComponentItem,
    action: "start" | "pause" | "reset"
  ) => {
    if (
      action === "reset" &&
      !confirm(
        `¿Reiniciar el contador de "${item.componentName || "este componente"}"?`
      )
    ) {
      return;
    }
    setTimerBusyId(item.id);
    try {
      const res = await controlTimerFn({ data: { id: item.id, action } });
      if (res?.item) {
        setDraft((prev) =>
          (prev ?? items).map((x) => (x.id === item.id ? res.item! : x))
        );
      }
      qc.invalidateQueries({ queryKey: ["critical-components"] });
      qc.invalidateQueries({ queryKey: ["my-portal-critical-components"] });
      qc.invalidateQueries({ queryKey: ["active-critical-alerts"] });
      toast.success(
        action === "start"
          ? "Cuenta atrás iniciada"
          : action === "pause"
            ? "Cuenta atrás pausada"
            : "Contador reiniciado"
      );
    } catch (e: any) {
      toast.error(
        e?.message ||
          "Guarda primero los cambios si acabas de añadir este componente"
      );
    } finally {
      setTimerBusyId(null);
    }
  };
  const clientContacts = contacts.data ?? [];
  const clientNames = clientContacts.map((c) => c.name).filter(Boolean);

  const findClientEmail = (name: string): string => {
    const norm = (name || "").trim().toLowerCase();
    if (!norm) return "";
    const exact = clientContacts.find((c) => c.name.trim().toLowerCase() === norm);
    if (exact?.email) return exact.email;
    if (norm.length >= 3) {
      const partial = clientContacts.find((c) => {
        const cn = c.name.trim().toLowerCase();
        return cn.includes(norm) || norm.includes(cn);
      });
      if (partial?.email) return partial.email;
    }
    return "";
  };

  const getEditableMaterials = (item: CriticalComponentItem): CriticalMaterialItem[] => {
    if (Array.isArray(item.materials)) return item.materials;
    if (item.materialCode?.trim() || item.materialName?.trim()) {
      return [{ code: item.materialCode ?? "", name: item.materialName ?? "", qty: "1" }];
    }
    return [];
  };

  const addMaterialRow = (item: CriticalComponentItem) => {
    const next = [...getEditableMaterials(item), { code: "", name: "", qty: "1" }];
    updateItem(item.id, { materials: next });
  };

  const updateMaterialRow = (
    item: CriticalComponentItem,
    idx: number,
    patch: Partial<CriticalMaterialItem>
  ) => {
    const curr = [...getEditableMaterials(item)];
    curr[idx] = { ...(curr[idx] ?? { code: "", name: "", qty: "1" }), ...patch };
    updateItem(item.id, {
      materials: curr,
      materialCode: curr[0]?.code ?? "",
      materialName: curr[0]?.name ?? "",
    });
  };

  const removeMaterialRow = (item: CriticalComponentItem, idx: number) => {
    const curr = getEditableMaterials(item).filter((_, i) => i !== idx);
    updateItem(item.id, {
      materials: curr,
      materialCode: curr[0]?.code ?? "",
      materialName: curr[0]?.name ?? "",
    });
  };

  const addItem = (preset?: {
    name: string;
    lifespanHours: number;
    warningThresholdHours: number;
  }) => {
    const initialClient = filterClient !== "all" ? filterClient : clientNames[0] || "";
    const autoEmail = findClientEmail(initialClient);
    const newItem: CriticalComponentItem = {
      id: `crit-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      enabled: true,
      clientName: initialClient,
      machineName: "",
      componentName: preset?.name || "",
      materials: [],
      materialCode: "",
      materialName: "",
      lifespanHours: preset?.lifespanHours || 4000,
      lastResetHours: 0,
      currentHours: 0,
      warningThresholdHours: preset?.warningThresholdHours || 200,
      notifyPopup: true,
      notifyEmail: true,
      notifyEmails: autoEmail,
      notifyWhatsapp: false,
      whatsappPhone: "",
      lastUpdatedAt: new Date().toISOString(),
      history: [],
    };
    setDraft([newItem, ...items]);
  };

  const updateItem = (id: string, patch: Partial<CriticalComponentItem>) => {
    setDraft(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };

  const removeItem = (id: string) => {
    if (!confirm("¿Eliminar este componente crítico?")) return;
    setDraft(items.filter((x) => x.id !== id));
  };

  const handleResetReplacement = (item: CriticalComponentItem) => {
    if (
      !confirm(
        `¿Confirmas que se ha sustituido "${item.componentName || "este componente"}" a las ${item.currentHours} h? La cuenta atrás se reiniciará.`
      )
    ) {
      return;
    }
    const nowIso = new Date().toISOString();
    const nextHistory = [
      ...(item.history ?? []),
      {
        date: nowIso,
        hours: item.currentHours,
        note: "Componente sustituido (cuenta atrás reiniciada)",
      },
    ];
    updateItem(item.id, {
      lastResetHours: item.currentHours,
      lastUpdatedAt: nowIso,
      history: nextHistory,
    });
    toast.success("Cambio registrado. Recuerda pulsar Guardar cambios.");
  };

  const handleSave = async () => {
    const invalid = items.find((x) => !x.componentName.trim());
    if (invalid) {
      toast.error("Indica el nombre de todos los componentes antes de guardar");
      return;
    }
    setSaving(true);
    try {
      await saveItems({
        data: {
          items: items.map((x) => ({
            ...x,
            componentName: x.componentName.trim(),
            lifespanHours: Math.max(1, Number(x.lifespanHours) || 1),
            lastResetHours: Math.max(0, Number(x.lastResetHours) || 0),
            currentHours: Math.max(0, Number(x.currentHours) || 0),
            warningThresholdHours: Math.max(0, Number(x.warningThresholdHours) || 0),
          })),
        },
      });
      toast.success("Componentes críticos y avisos guardados");
      qc.invalidateQueries({ queryKey: ["critical-components"] });
      qc.invalidateQueries({ queryKey: ["active-critical-alerts"] });
    } catch (e: any) {
      toast.error(e?.message || "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  const handleSendEmail = async (item: CriticalComponentItem) => {
    setSendingId(item.id);
    try {
      const res = await sendEmailFn({ data: { id: item.id } });
      toast.success(`Aviso enviado por correo a ${res.to.join(", ")}`);
      qc.invalidateQueries({ queryKey: ["critical-components"] });
    } catch (e: any) {
      toast.error(
        e?.message ||
          "Guarda primero los cambios o revisa que el correo esté configurado"
      );
    } finally {
      setSendingId(null);
    }
  };

  const handleSendWhatsApp = (item: CriticalComponentItem) => {
    const msg = buildMaintenanceAlertMessage(item);
    const url = buildWhatsAppUrl(item.whatsappPhone, msg);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (isLoading && !draft) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        Cargando control de vida de componentes críticos…
      </div>
    );
  }

  const filteredItems =
    filterClient === "all"
      ? items
      : items.filter(
          (x) =>
            (x.clientName || "").trim().toLowerCase() ===
            filterClient.trim().toLowerCase()
        );

  return (
    <div className="space-y-5">
      {/* Cabecera y plantillas rápidas */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <Gauge className="h-4 w-4 text-primary" />
              Control de horas de vida de componentes críticos
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cuenta atrás automática de horas de vida útil con avisos por pop-up, correo electrónico y WhatsApp antes de que ocurra una avería.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => addItem()}
            className="rounded-xl h-9 px-3.5 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Añadir componente</span>
          </Button>
        </div>

        {/* Plantillas rápidas */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-muted-foreground block">
            Añadir rápido desde plantilla:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {CRITICAL_COMPONENT_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => addItem(p)}
                className="px-2.5 py-1 rounded-lg border border-border bg-background hover:border-primary/50 hover:bg-primary/5 text-xs font-medium text-foreground transition-colors cursor-pointer"
              >
                + {p.name} ({p.lifespanHours} h)
              </button>
            ))}
          </div>
        </div>

        {/* Filtro por cliente y Guardar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Cliente:</span>
            <select
              value={filterClient}
              onChange={(e) => setFilterClient(e.target.value)}
              className="h-9 rounded-xl border border-input bg-background text-foreground px-3 text-xs font-semibold"
            >
              <option value="all">Todos los clientes ({items.length})</option>
              {clientNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl h-9 px-4 text-xs sm:text-sm font-semibold gap-2 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{saving ? "Guardando…" : "Guardar cambios"}</span>
          </Button>
        </div>
      </div>

      {/* Listado de componentes críticos */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No hay componentes críticos configurados todavía. Usa <strong>+ Añadir componente</strong> o una de las plantillas de arriba.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const st = computeCriticalStatus(item, nowTick);
            const barColor = st.isOverdue
              ? "bg-destructive"
              : st.isWarning
                ? "bg-amber-500"
                : "bg-emerald-500";

            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 sm:p-5 space-y-4 shadow-xs transition-colors ${
                  !item.enabled
                    ? "border-border/70 bg-muted/20 opacity-75"
                    : st.isOverdue
                      ? "border-destructive/50 bg-destructive/5"
                      : st.isWarning
                        ? "border-amber-500/50 bg-amber-500/5"
                        : "border-border bg-card"
                }`}
              >
                {/* Cabecera de la tarjeta con estado y cuenta atrás */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {st.isOverdue ? (
                      <Badge className="bg-destructive text-destructive-foreground gap-1 font-mono">
                        <AlertTriangle className="h-3 w-3" /> Vencido (+{formatHoursHMS(st.remainingHours)})
                      </Badge>
                    ) : st.isWarning ? (
                      <Badge className="bg-amber-500 text-white gap-1 font-mono">
                        <AlertTriangle className="h-3 w-3" /> Faltan {formatHoursHMS(st.remainingHours)}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 gap-1 font-mono">
                        <CheckCircle2 className="h-3 w-3" /> Faltan {formatHoursHMS(st.remainingHours)}
                      </Badge>
                    )}
                    <span className="font-bold text-sm text-foreground">
                      {item.componentName || "Nuevo componente"}
                    </span>
                    {item.clientName && (
                      <Badge variant="outline" className="text-[11px]">
                        {item.clientName}
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground cursor-pointer">
                      <span>Activo</span>
                      <Switch
                        checked={item.enabled}
                        onCheckedChange={(v) => updateItem(item.id, { enabled: v })}
                      />
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeItem(item.id)}
                      aria-label="Eliminar"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Barra de progreso de vida útil */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      Uso: <strong className="text-foreground font-mono">{formatHoursHMS(st.hoursUsed)}</strong> / <span className="font-mono">{formatHoursHMS(item.lifespanHours)}</span> ({st.percentUsed}%)
                    </span>
                    <span>
                      Cambio previsto: <strong className="text-foreground font-mono">{formatHoursHMS(st.nextChangeAt)}</strong>
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden border border-border/50">
                    <div
                      className={`h-full transition-all ${barColor}`}
                      style={{ width: `${st.percentUsed}%` }}
                    />
                  </div>
                </div>

                {/* Detalles / notas visibles para el cliente al pulsar el elemento */}
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Detalles / observaciones para el cliente (se muestran en el pop-up al pulsar)
                  </span>
                  <Textarea
                    rows={2}
                    placeholder="Ej. Próxima revisión recomendada, instrucciones, repuestos a tener listos…"
                    value={item.details ?? ""}
                    onChange={(e) => updateItem(item.id, { details: e.target.value })}
                    className="bg-background text-xs sm:text-sm min-h-14"
                  />
                </label>

                {/* Datos principales */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-muted-foreground">Cliente</span>
                    <Input
                      list={`crit-clients-${item.id}`}
                      placeholder="Elegir cliente…"
                      value={item.clientName}
                      onChange={(e) => {
                        const nextClient = e.target.value;
                        const autoEmail = findClientEmail(nextClient);
                        updateItem(item.id, {
                          clientName: nextClient,
                          ...(autoEmail ? { notifyEmails: autoEmail } : {}),
                        });
                      }}
                      className="bg-background h-9 text-xs sm:text-sm"
                    />
                    <datalist id={`crit-clients-${item.id}`}>
                      {clientNames.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-muted-foreground">Máquina</span>
                    <Input
                      placeholder="Ej. Duroc"
                      value={item.machineName}
                      onChange={(e) => updateItem(item.id, { machineName: e.target.value })}
                      className="bg-background h-9 text-xs sm:text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-muted-foreground">Componente crítico</span>
                    <Input
                      placeholder="Ej. Columnas de zeolita"
                      value={item.componentName}
                      onChange={(e) => updateItem(item.id, { componentName: e.target.value })}
                      className="bg-background h-9 text-xs sm:text-sm"
                    />
                  </label>
                </div>

                {/* Múltiples materiales / repuestos del stock */}
                <div className="space-y-2.5 rounded-xl border border-border/70 bg-background/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5 text-primary" /> Materiales / Repuestos ({getEditableMaterials(item).length})
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => addMaterialRow(item)}
                      className="h-7 px-2.5 text-[11px] font-semibold rounded-lg gap-1 hover:border-primary/50 hover:text-primary cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Añadir repuesto
                    </Button>
                  </div>

                  {getEditableMaterials(item).length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      Sin repuestos asociados. Pulsa <strong>+ Añadir repuesto</strong> para añadir uno o varios elementos.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {getEditableMaterials(item).map((mat, mIdx) => (
                        <div
                          key={mIdx}
                          className="grid grid-cols-1 sm:grid-cols-[10rem_1fr_4.5rem_auto] gap-2 items-center"
                        >
                          <MaterialPicker
                            value={mat.code}
                            placeholder="Ref. material"
                            onChange={(v) => updateMaterialRow(item, mIdx, { code: v })}
                            onPick={(m) =>
                              updateMaterialRow(item, mIdx, {
                                code: m.codigo,
                                name: m.descripcion,
                              })
                            }
                          />
                          <Input
                            placeholder="Descripción del repuesto"
                            value={mat.name}
                            onChange={(e) =>
                              updateMaterialRow(item, mIdx, { name: e.target.value })
                            }
                            className="bg-background h-9 text-xs"
                          />
                          <Input
                            placeholder="Cant."
                            value={mat.qty ?? "1"}
                            onChange={(e) =>
                              updateMaterialRow(item, mIdx, { qty: e.target.value })
                            }
                            className="bg-background h-9 text-xs text-center font-mono"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removeMaterialRow(item, mIdx)}
                            aria-label="Quitar repuesto"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Contadores de horas */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Vida útil (h)</span>
                    <Input
                      type="number"
                      min={1}
                      value={item.lifespanHours}
                      onChange={(e) =>
                        updateItem(item.id, { lifespanHours: Number(e.target.value) || 0 })
                      }
                      className="bg-background h-9 text-xs sm:text-sm font-mono font-bold"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Último cambio (h)</span>
                    <Input
                      type="number"
                      min={0}
                      value={item.lastResetHours}
                      onChange={(e) =>
                        updateItem(item.id, { lastResetHours: Number(e.target.value) || 0 })
                      }
                      className="bg-background h-9 text-xs sm:text-sm font-mono font-bold"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Horómetro actual (h)</span>
                    <Input
                      type="number"
                      min={0}
                      value={item.currentHours}
                      onChange={(e) =>
                        updateItem(item.id, { currentHours: Number(e.target.value) || 0 })
                      }
                      className="bg-background h-9 text-xs sm:text-sm font-mono font-bold"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-muted-foreground">Avisar faltando (h)</span>
                    <Input
                      type="number"
                      min={0}
                      value={item.warningThresholdHours}
                      onChange={(e) =>
                        updateItem(item.id, {
                          warningThresholdHours: Number(e.target.value) || 0,
                        })
                      }
                      className="bg-background h-9 text-xs sm:text-sm font-mono font-bold"
                    />
                  </label>
                </div>

                {/* Visibilidad en el portal por usuario */}
                <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-primary" /> ¿Qué usuarios pueden verlo en su pantalla principal?
                  </span>
                  {portalUsers.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">No hay usuarios cargados todavía.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {portalUsers.map((u) => {
                        const visibleIds = item.visibleToUserIds ?? [];
                        const selected = visibleIds.includes(u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              const nextIds = selected
                                ? visibleIds.filter((id) => id !== u.id)
                                : [...visibleIds, u.id];
                              updateItem(item.id, { visibleToUserIds: nextIds });
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                              selected
                                ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                                : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                            }`}
                          >
                            {u.username}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Canales de aviso: Pop-up, Correo y WhatsApp */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                  <label className="flex items-center justify-between rounded-xl border border-border/70 bg-background px-3 py-2 text-xs cursor-pointer">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                      <Bell className="h-3.5 w-3.5 text-primary" /> Aviso Pop-up
                    </span>
                    <Switch
                      checked={item.notifyPopup}
                      onCheckedChange={(v) => updateItem(item.id, { notifyPopup: v })}
                    />
                  </label>

                  <div className="rounded-xl border border-border/70 bg-background p-2.5 space-y-1.5">
                    <label className="flex items-center justify-between text-xs cursor-pointer">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                        <Mail className="h-3.5 w-3.5 text-primary" /> Correo electrónico
                      </span>
                      <Switch
                        checked={item.notifyEmail}
                        onCheckedChange={(v) => updateItem(item.id, { notifyEmail: v })}
                      />
                    </label>
                    {item.notifyEmail && (() => {
                      const dbEmail = findClientEmail(item.clientName);
                      return (
                        <div className="space-y-1">
                          {dbEmail && (
                            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium truncate">
                              BD cliente: {dbEmail}
                            </p>
                          )}
                          <Input
                            placeholder={dbEmail || "Correos extra (sep. por coma)"}
                            value={item.notifyEmails ?? ""}
                            onChange={(e) => updateItem(item.id, { notifyEmails: e.target.value })}
                            className="h-8 text-[11px] bg-card"
                          />
                        </div>
                      );
                    })()}
                  </div>

                  <div className="rounded-xl border border-border/70 bg-background p-2.5 space-y-1.5">
                    <label className="flex items-center justify-between text-xs cursor-pointer">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-500" /> WhatsApp
                      </span>
                      <Switch
                        checked={item.notifyWhatsapp}
                        onCheckedChange={(v) => updateItem(item.id, { notifyWhatsapp: v })}
                      />
                    </label>
                    {item.notifyWhatsapp && (
                      <Input
                        placeholder="Teléfono (ej. 34600111222)"
                        value={item.whatsappPhone ?? ""}
                        onChange={(e) => updateItem(item.id, { whatsappPhone: e.target.value })}
                        className="h-8 text-[11px] bg-card"
                      />
                    )}
                  </div>
                </div>

                {/* Acciones rápidas: Empezar / Pausar / Reiniciar + Avisos */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!item.timerRunning ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={timerBusyId === item.id}
                        onClick={() => handleTimerAction(item, "start")}
                        className="h-8 rounded-lg text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Empezar a descontar
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={timerBusyId === item.id}
                        onClick={() => handleTimerAction(item, "pause")}
                        className="h-8 rounded-lg text-xs font-semibold gap-1.5 border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pausar
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={timerBusyId === item.id}
                      onClick={() => handleTimerAction(item, "reset")}
                      className="h-8 rounded-lg text-xs gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-primary" />
                      Reiniciar
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleResetReplacement(item)}
                      className="h-8 rounded-lg text-xs gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-primary" />
                      Registrar cambio
                    </Button>
                  {item.notifyEmail && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={sendingId === item.id}
                      onClick={() => handleSendEmail(item)}
                      className="h-8 rounded-lg text-xs gap-1.5 cursor-pointer"
                    >
                      {sendingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Mail className="h-3.5 w-3.5 text-primary" />
                      )}
                      Avisar por correo
                    </Button>
                  )}
                  {item.notifyWhatsapp && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleSendWhatsApp(item)}
                      className="h-8 rounded-lg text-xs gap-1.5 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Avisar por WhatsApp
                    </Button>
                  )}
                  </div>
                </div>

                {/* Historial de horómetro */}
                {item.history && item.history.length > 0 && (
                  <div className="border-t border-border/50 pt-2 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Historial de lecturas ({item.history.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {item.history.slice(-6).map((h, i) => (
                        <span
                          key={i}
                          className="rounded-md bg-muted/50 border border-border/50 px-2 py-0.5 text-[11px] font-mono"
                        >
                          <strong className="text-primary">
                            {new Date(h.date).toLocaleDateString("es-ES")}
                          </strong>{" "}
                          · {h.hours} h
                          {h.note ? ` (${h.note})` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
