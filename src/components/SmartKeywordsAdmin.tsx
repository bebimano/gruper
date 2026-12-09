import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Wand2,
  Plus,
  Trash2,
  Save,
  Users,
  Loader2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useWorkerInitials } from "@/lib/worker-initials";
import {
  getSmartKeywordsConfigServer,
  saveSmartKeywordsConfigServer,
} from "@/lib/reports.functions";
import {
  SMART_FIELD_OPTIONS,
  type SmartFieldType,
  type SmartKeywordRule,
  type SmartKeywordsConfig,
} from "@/lib/smart-keywords";

export function SmartKeywordsAdmin() {
  const qc = useQueryClient();
  const fetchConfig = useServerFn(getSmartKeywordsConfigServer);
  const saveConfig = useServerFn(saveSmartKeywordsConfigServer);
  const { workerList, isLoading: loadingWorkers } = useWorkerInitials();

  const { data: serverConfig, isLoading } = useQuery({
    queryKey: ["smart-keywords-config"],
    queryFn: () => fetchConfig(),
  });

  const [draft, setDraft] = useState<SmartKeywordsConfig | null>(null);
  const [keywordsText, setKeywordsText] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (serverConfig && !draft) {
      setDraft(serverConfig);
      const map: Record<string, string> = {};
      for (const r of serverConfig.rules) {
        map[r.id] = r.keywords.join(", ");
      }
      setKeywordsText(map);
    }
  }, [serverConfig, draft]);

  const activeConfig = draft ?? serverConfig;

  const updateRule = (id: string, patch: Partial<SmartKeywordRule>) => {
    if (!activeConfig) return;
    setDraft({
      ...activeConfig,
      rules: activeConfig.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const toggleField = (ruleId: string, field: SmartFieldType) => {
    if (!activeConfig) return;
    const rule = activeConfig.rules.find((r) => r.id === ruleId);
    if (!rule) return;
    const has = rule.fields.includes(field);
    const nextFields = has
      ? rule.fields.filter((f) => f !== field)
      : [...rule.fields, field];
    updateRule(ruleId, { fields: nextFields });
  };

  const addRule = () => {
    if (!activeConfig) return;
    const newId = `kw-${Date.now()}`;
    const newRule: SmartKeywordRule = {
      id: newId,
      enabled: true,
      keywords: [""],
      title: "",
      fields: ["serial_new", "work_hours"],
    };
    setKeywordsText((prev) => ({ ...prev, [newId]: "" }));
    setDraft({
      ...activeConfig,
      rules: [...activeConfig.rules, newRule],
    });
  };

  const removeRule = (id: string) => {
    if (!activeConfig) return;
    setDraft({
      ...activeConfig,
      rules: activeConfig.rules.filter((r) => r.id !== id),
    });
  };

  const toggleUser = (userId: string, enabled: boolean) => {
    if (!activeConfig) return;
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
    const cleanedRules = activeConfig.rules.map((r) => {
      const rawKw = keywordsText[r.id] ?? r.keywords.join(", ");
      const kwList = rawKw
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return {
        ...r,
        title: r.title.trim() || kwList[0] || "Trabajo realizado",
        keywords: kwList,
      };
    });

    if (cleanedRules.some((r) => r.enabled && r.keywords.length === 0)) {
      toast.error("Añade al menos una palabra clave en cada regla activa");
      return;
    }

    setSaving(true);
    try {
      await saveConfig({
        data: {
          rules: cleanedRules,
          applyToAll: activeConfig.applyToAll,
          enabledUserIds: activeConfig.enabledUserIds,
        },
      });
      setDraft({ ...activeConfig, rules: cleanedRules });
      toast.success("Detección automática de palabras guardada");
      qc.invalidateQueries({ queryKey: ["smart-keywords-config"] });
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
        Cargando reglas de detección…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Reglas de palabras clave */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <Wand2 className="h-4 w-4 text-primary" />
              Detección automática de palabras
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cuando el técnico escriba una palabra clave en «Trabajo realizado» (parte de trabajo o taller), se desplegará una tarjeta para completar datos profesionales al instante.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={addRule}
            className="rounded-xl h-9 px-3.5 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Añadir palabra clave</span>
          </Button>
        </div>

        {activeConfig.rules.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center">
            No hay reglas configuradas. Pulsa «Añadir palabra clave» para crear una.
          </p>
        )}

        <div className="space-y-3">
          {activeConfig.rules.map((rule, idx) => (
            <div
              key={rule.id}
              className={`rounded-xl border p-4 space-y-3 transition-colors ${
                rule.enabled
                  ? "border-primary/40 bg-primary/5"
                  : "border-border/80 bg-muted/20 opacity-80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary text-xs font-bold">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-bold text-foreground flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    {rule.title.trim() || `Regla ${idx + 1}`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={rule.enabled}
                    onCheckedChange={(v) => updateRule(rule.id, { enabled: v })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeRule(rule.id)}
                    aria-label="Eliminar regla"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Texto profesional autocompletado
                  </span>
                  <Input
                    placeholder="Ej. Revisión de concentrador de oxígeno"
                    value={rule.title}
                    onChange={(e) => updateRule(rule.id, { title: e.target.value })}
                    className="bg-background"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Palabras a detectar (separadas por comas)
                  </span>
                  <Input
                    placeholder="Ej. revision concentrador, concentrador oxigeno"
                    value={keywordsText[rule.id] ?? rule.keywords.join(", ")}
                    onChange={(e) =>
                      setKeywordsText((prev) => ({ ...prev, [rule.id]: e.target.value }))
                    }
                    className="bg-background"
                  />
                </label>
              </div>

              <div className="space-y-1.5 pt-1">
                <span className="text-xs font-semibold text-muted-foreground block">
                  Opciones a mostrar al técnico:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SMART_FIELD_OPTIONS.map((opt) => {
                    const active = rule.fields.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleField(rule.id, opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                          active
                            ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                            : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Selección de usuarios */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <Users className="h-4 w-4 text-primary" />
              ¿Para qué usuarios activar la detección?
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Activa o desactiva la tarjeta contextual por usuario (funciona en partes de trabajo y de taller).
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
            <span className="font-semibold text-foreground">
              Activar para todos los trabajadores
            </span>
            <span className="block text-xs text-muted-foreground">
              Todos los técnicos verán la tarjeta inteligente al escribir palabras clave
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

        <div className="pt-2 flex justify-end border-t border-border/60">
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl h-10 px-5 text-sm font-semibold gap-2 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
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
