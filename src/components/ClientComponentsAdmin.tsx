import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  FolderKanban,
  Plus,
  Trash2,
  Save,
  Building2,
  Loader2,
  Clock,
  Cpu,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useReportContacts } from "@/components/ReportContactsAdmin";
import {
  getClientComponentsConfigServer,
  saveClientComponentsConfigServer,
  getClientComponentsFolderServer,
  saveClientComponentsFolderServer,
} from "@/lib/reports.functions";
import {
  isClientComponentsEnabledForClient,
  normalizeClientKey,
  type ClientComponentsConfig,
  type ClientSavedComponent,
  type ComponentTypeDef,
} from "@/lib/client-components";

export function ClientComponentsAdmin() {
  const qc = useQueryClient();
  const contacts = useReportContacts();
  const fetchConfig = useServerFn(getClientComponentsConfigServer);
  const saveConfig = useServerFn(saveClientComponentsConfigServer);
  const fetchFolder = useServerFn(getClientComponentsFolderServer);
  const saveFolder = useServerFn(saveClientComponentsFolderServer);

  const { data: serverConfig, isLoading } = useQuery({
    queryKey: ["client-components-config"],
    queryFn: () => fetchConfig(),
  });

  const [draft, setDraft] = useState<ClientComponentsConfig | null>(null);
  const [keywordsText, setKeywordsText] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [selectedClient, setSelectedClient] = useState<string>("");

  useEffect(() => {
    if (serverConfig && !draft) {
      setDraft(serverConfig);
      const map: Record<string, string> = {};
      for (const t of serverConfig.types) {
        map[t.id] = t.keywords.join(", ");
      }
      setKeywordsText(map);
    }
  }, [serverConfig, draft]);

  const clientList = (contacts.data ?? []).map((c) => c.name).filter(Boolean);
  useEffect(() => {
    if (!selectedClient && clientList.length > 0) {
      setSelectedClient(clientList[0]);
    }
  }, [clientList, selectedClient]);

  const folderQuery = useQuery({
    queryKey: ["client-components-folder", normalizeClientKey(selectedClient)],
    enabled: !!selectedClient.trim(),
    queryFn: () => fetchFolder({ data: { clientName: selectedClient } }),
  });

  const activeConfig = draft ?? serverConfig;

  const updateType = (id: string, patch: Partial<ComponentTypeDef>) => {
    if (!activeConfig) return;
    setDraft({
      ...activeConfig,
      types: activeConfig.types.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
  };

  const addType = () => {
    if (!activeConfig) return;
    const newId = `comp-${Date.now()}`;
    const newType: ComponentTypeDef = {
      id: newId,
      name: "",
      keywords: [""],
      autoSave: true,
      enabled: true,
    };
    setKeywordsText((p) => ({ ...p, [newId]: "" }));
    setDraft({
      ...activeConfig,
      types: [...activeConfig.types, newType],
    });
  };

  const removeType = (id: string) => {
    if (!activeConfig) return;
    setDraft({
      ...activeConfig,
      types: activeConfig.types.filter((t) => t.id !== id),
    });
  };

  const toggleClientAccess = (clientName: string, on: boolean) => {
    if (!activeConfig) return;
    const key = normalizeClientKey(clientName);
    if (!key) return;

    if (activeConfig.applyToAllClients) {
      const nextDisabled = on
        ? activeConfig.disabledClients.filter((c) => c !== key)
        : Array.from(new Set([...activeConfig.disabledClients, key]));
      setDraft({ ...activeConfig, disabledClients: nextDisabled });
    } else {
      const nextEnabled = on
        ? Array.from(new Set([...activeConfig.enabledClients, key]))
        : activeConfig.enabledClients.filter((c) => c !== key);
      setDraft({ ...activeConfig, enabledClients: nextEnabled });
    }
  };

  const handleSaveConfig = async () => {
    if (!activeConfig) return;
    const cleanedTypes = activeConfig.types.map((t, idx) => {
      const rawKw = keywordsText[t.id] ?? t.keywords.join(", ");
      const kwList = rawKw
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return {
        ...t,
        name: t.name.trim() || `Componente ${idx + 1}`,
        keywords: kwList,
      };
    });

    setSaving(true);
    try {
      await saveConfig({
        data: {
          types: cleanedTypes,
          applyToAllClients: activeConfig.applyToAllClients,
          enabledClients: activeConfig.enabledClients,
          disabledClients: activeConfig.disabledClients,
        },
      });
      setDraft({ ...activeConfig, types: cleanedTypes });
      toast.success("Configuración de componentes por cliente guardada");
      qc.invalidateQueries({ queryKey: ["client-components-config"] });
      qc.invalidateQueries({ queryKey: ["client-components-folder"] });
    } catch (e: any) {
      toast.error(e?.message || "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedItem = async (itemId: string) => {
    if (!selectedClient || !folderQuery.data) return;
    const nextItems = folderQuery.data.items.filter((i) => i.id !== itemId);
    try {
      await saveFolder({ data: { clientName: selectedClient, items: nextItems } });
      toast.success("Componente eliminado de la carpeta del cliente");
      qc.invalidateQueries({
        queryKey: ["client-components-folder", normalizeClientKey(selectedClient)],
      });
    } catch (e: any) {
      toast.error(e?.message || "No se pudo eliminar");
    }
  };

  if (isLoading || !activeConfig) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        Cargando componentes por cliente…
      </div>
    );
  }

  const savedItems: ClientSavedComponent[] = folderQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      {/* 1. Tipos de componentes y autoguardado */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <Cpu className="h-4 w-4 text-primary" />
              Componentes con carpeta por cliente
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Define qué componentes (Concentradores de Oxígeno, Bomba de Recirculación, Generador de Ozono, Venturi…) se guardan automáticamente en la carpeta del cliente al hacer un parte.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={addType}
            className="rounded-xl h-9 px-3.5 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Añadir componente</span>
          </Button>
        </div>

        <div className="space-y-3">
          {activeConfig.types.map((t, idx) => (
            <div
              key={t.id}
              className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                t.enabled
                  ? "border-primary/40 bg-primary/5"
                  : "border-border/80 bg-muted/20 opacity-75"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary text-xs font-bold">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-bold text-foreground">
                    {t.name.trim() || `Nuevo componente ${idx + 1}`}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground cursor-pointer">
                    <span>Autoguardar</span>
                    <Switch
                      checked={t.autoSave}
                      onCheckedChange={(v) => updateType(t.id, { autoSave: v })}
                    />
                  </label>
                  <Switch
                    checked={t.enabled}
                    onCheckedChange={(v) => updateType(t.id, { enabled: v })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeType(t.id)}
                    aria-label="Eliminar componente"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Nombre del apartado / componente
                  </span>
                  <Input
                    placeholder="Ej. Generador de Ozono, Venturi…"
                    value={t.name}
                    onChange={(e) => updateType(t.id, { name: e.target.value })}
                    className="bg-background"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Palabras clave en el parte (separadas por comas)
                  </span>
                  <Input
                    placeholder="Ej. ozono, generador ozono"
                    value={keywordsText[t.id] ?? t.keywords.join(", ")}
                    onChange={(e) =>
                      setKeywordsText((p) => ({ ...p, [t.id]: e.target.value }))
                    }
                    className="bg-background"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Activar por cliente */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <Building2 className="h-4 w-4 text-primary" />
              ¿Para qué clientes activar el guardado automático?
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Activa o desactiva esta carpeta inteligente por cada cliente.
            </p>
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl bg-primary/5 border border-primary/25 px-3.5 py-2.5 text-sm cursor-pointer">
          <div>
            <span className="font-semibold text-foreground">Activar para todos los clientes</span>
            <span className="block text-xs text-muted-foreground">
              Puedes desactivar clientes concretos abajo si lo prefieres
            </span>
          </div>
          <Switch
            checked={activeConfig.applyToAllClients}
            onCheckedChange={(v) =>
              setDraft({
                ...activeConfig,
                applyToAllClients: v,
                disabledClients: [],
                enabledClients: v
                  ? []
                  : clientList.map((c) => normalizeClientKey(c)),
              })
            }
          />
        </label>

        {clientList.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {clientList.map((name) => {
              const isOn = isClientComponentsEnabledForClient(activeConfig, name);
              return (
                <label
                  key={name}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm cursor-pointer transition-colors ${
                    isOn
                      ? "border-primary/40 bg-primary/5"
                      : "border-border/70 bg-background hover:bg-muted/40"
                  }`}
                >
                  <span className="font-medium text-foreground truncate">{name}</span>
                  <Switch
                    checked={isOn}
                    onCheckedChange={(v) => toggleClientAccess(name, v)}
                  />
                </label>
              );
            })}
          </div>
        )}

        <div className="pt-2 flex justify-end border-t border-border/60">
          <Button
            type="button"
            onClick={handleSaveConfig}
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

      {/* 3. Carpeta guardada por cliente */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2 text-foreground">
              <FolderKanban className="h-4 w-4 text-primary" />
              Carpeta de componentes guardados por cliente
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Números de serie, horas de trabajo e historial guardado automáticamente para cada cliente.
            </p>
          </div>
          {clientList.length > 0 && (
            <select
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              className="h-9 rounded-xl border border-input bg-background text-foreground px-3 text-xs sm:text-sm font-semibold"
            >
              {clientList.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>

        {folderQuery.isLoading ? (
          <p className="text-xs text-muted-foreground">Cargando carpeta…</p>
        ) : savedItems.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4 text-center">
            Aún no hay componentes guardados para <strong>{selectedClient || "este cliente"}</strong>. Se guardarán automáticamente al rellenar un parte de trabajo o taller.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedItems.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-border/80 bg-background p-3.5 space-y-2 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge variant="outline" className="text-[10px] font-bold bg-primary/10 text-primary border-primary/25">
                      {item.componentName}
                    </Badge>
                    <p className="font-mono font-bold text-sm text-foreground mt-1">
                      N/S: {item.serialNumber}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDeleteSavedItem(item.id)}
                    aria-label="Eliminar componente guardado"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {item.workHours && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3 text-primary" />
                      {item.workHours}
                    </span>
                  )}
                  {item.ownership && (
                    <Badge variant="outline" className="text-[10px]">
                      {item.ownership}
                    </Badge>
                  )}
                  <span>
                    Actualizado: {new Date(item.updatedAt).toLocaleDateString("es-ES")}
                  </span>
                </div>

                {item.lastAction && (
                  <p className="text-[11px] text-muted-foreground line-clamp-2 border-t border-border/50 pt-1.5">
                    {item.lastAction}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
