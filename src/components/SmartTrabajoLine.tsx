import { useState } from "react";
import { Sparkles, Check, X, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  findMatchingKeywordRule,
  formatSmartCompletion,
  normalizeKeywordText,
  type SmartFieldValues,
  type SmartKeywordRule,
} from "@/lib/smart-keywords";
import type { ClientSavedComponent } from "@/lib/client-components";

interface SmartTrabajoLineProps {
  value: string;
  onChange: (next: string) => void;
  onRemove: () => void;
  rules: SmartKeywordRule[];
  smartEnabled: boolean;
  savedComponents?: ClientSavedComponent[];
  disabled?: boolean;
}

export function SmartTrabajoLine({
  value,
  onChange,
  onRemove,
  rules,
  smartEnabled,
  savedComponents = [],
  disabled = false,
}: SmartTrabajoLineProps) {
  const [dismissedRuleId, setDismissedRuleId] = useState<string | null>(null);
  const [fields, setFields] = useState<SmartFieldValues>({});

  const matchedRule =
    smartEnabled && !disabled ? findMatchingKeywordRule(value, rules) : null;

  const showCard = matchedRule !== null && dismissedRuleId !== matchedRule.id;

  // Filtrar los N/S guardados del cliente que correspondan a este componente (o mostrar todos si hay pocos)
  const relevantSaved = (() => {
    if (!matchedRule || savedComponents.length === 0) return [];
    const normTitle = normalizeKeywordText(matchedRule.title);
    const matching = savedComponents.filter((c) => {
      const nc = normalizeKeywordText(c.componentName);
      return (
        normTitle.includes("concentrador") && nc.includes("concentrador") ||
        normTitle.includes("bomba") && nc.includes("bomba") ||
        normTitle.includes(nc) ||
        nc.includes(normTitle)
      );
    });
    return matching.length > 0 ? matching : savedComponents;
  })();

  const handleApply = () => {
    if (!matchedRule) return;
    const formatted = formatSmartCompletion(matchedRule, fields, value);
    onChange(formatted);
    setFields({});
    setDismissedRuleId(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleApply();
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2">
        <Textarea
          placeholder="Descripción del trabajo realizado..."
          rows={2}
          value={value}
          onChange={(e) => {
            const nextVal = e.target.value;
            onChange(nextVal);
            if (!nextVal.trim()) {
              setDismissedRuleId(null);
              setFields({});
            }
          }}
          className="flex-1 min-h-11"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="print:hidden text-muted-foreground hover:text-destructive shrink-0"
          aria-label="Quitar línea"
          onClick={onRemove}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {showCard && matchedRule && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 space-y-2.5 shadow-xs animate-in fade-in slide-in-from-top-1 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              {matchedRule.title}
            </span>
            <button
              type="button"
              onClick={() => setDismissedRuleId(matchedRule.id)}
              aria-label="Cerrar sugerencia"
              className="text-muted-foreground hover:text-foreground p-0.5 rounded cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {relevantSaved.length > 0 && (
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                <History className="h-3 w-3 text-primary" /> N/S guardados de este cliente (pulsa para rellenar):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {relevantSaved.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() =>
                      setFields((p) => ({
                        ...p,
                        serial_new:
                          sc.serialNumber !== "Sin N/S"
                            ? sc.serialNumber
                            : sc.variables?.["numero_serie"] || p.serial_new || "",
                        work_hours: sc.workHours || sc.variables?.["horas_trabajo"] || p.work_hours || "",
                        pureza: sc.variables?.["pureza"] || p.pureza || "",
                        presion_entrada_venturi:
                          sc.variables?.["presion_entrada_venturi"] || p.presion_entrada_venturi || "",
                        presion_salida_venturi:
                          sc.variables?.["presion_salida_venturi"] || p.presion_salida_venturi || "",
                        ownership:
                          sc.ownership === "Gruper" || sc.ownership === "Cliente"
                            ? sc.ownership
                            : p.ownership ?? "",
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-primary hover:bg-primary/10 transition-colors cursor-pointer"
                  >
                    <span className="font-mono font-bold text-primary">{sc.serialNumber}</span>
                    {sc.workHours && (
                      <span className="text-[11px] text-muted-foreground">· {sc.workHours}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {matchedRule.fields.includes("serial_new") && (
              <Input
                placeholder={
                  matchedRule.fields.includes("serial_old")
                    ? "Nº de serie nuevo"
                    : "Nº de serie (ej. OX-2024-81)"
                }
                value={fields.serial_new ?? ""}
                onChange={(e) => setFields((p) => ({ ...p, serial_new: e.target.value }))}
                onKeyDown={handleKeyDown}
                className="h-9 text-xs bg-background"
              />
            )}

            {matchedRule.fields.includes("serial_old") && (
              <Input
                placeholder="Nº de serie retirado (opcional)"
                value={fields.serial_old ?? ""}
                onChange={(e) => setFields((p) => ({ ...p, serial_old: e.target.value }))}
                onKeyDown={handleKeyDown}
                className="h-9 text-xs bg-background"
              />
            )}

            {matchedRule.fields.includes("work_hours") && (
              <Input
                placeholder="Horas de trabajo (ej. 4.850 h)"
                value={fields.work_hours ?? ""}
                onChange={(e) => setFields((p) => ({ ...p, work_hours: e.target.value }))}
                onKeyDown={handleKeyDown}
                className="h-9 text-xs bg-background"
              />
            )}

            {(
              [
                { id: "presion_entrada_venturi", placeholder: "Presión entrada Venturi (ej. 2.5 bar)" },
                { id: "presion_salida_venturi", placeholder: "Presión salida Venturi (ej. 1.2 bar)" },
                { id: "aspiracion", placeholder: "Aspiración (ej. -0.4 bar)" },
                { id: "pureza", placeholder: "Pureza (ej. 93%)" },
                { id: "litros_minuto", placeholder: "Litros por minuto (ej. 10 L/min)" },
              ] as const
            ).map(
              (cfg) =>
                matchedRule.fields.includes(cfg.id) && (
                  <Input
                    key={cfg.id}
                    placeholder={cfg.placeholder}
                    value={fields[cfg.id] ?? ""}
                    onChange={(e) => setFields((p) => ({ ...p, [cfg.id]: e.target.value }))}
                    onKeyDown={handleKeyDown}
                    className="h-9 text-xs bg-background"
                  />
                )
            )}

            {matchedRule.fields.includes("notes") && (
              <Input
                placeholder="Observación / detalle extra"
                value={fields.notes ?? ""}
                onChange={(e) => setFields((p) => ({ ...p, notes: e.target.value }))}
                onKeyDown={handleKeyDown}
                className="h-9 text-xs bg-background"
              />
            )}
          </div>

          {matchedRule.fields.includes("ownership") && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-muted-foreground">Propiedad:</span>
              {(["Gruper", "Cliente"] as const).map((owner) => {
                const selected = fields.ownership === owner;
                return (
                  <button
                    key={owner}
                    type="button"
                    onClick={() =>
                      setFields((p) => ({
                        ...p,
                        ownership: p.ownership === owner ? "" : owner,
                      }))
                    }
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      selected
                        ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                        : "bg-background text-foreground border-border hover:border-primary/50"
                    }`}
                  >
                    {owner}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-0.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setDismissedRuleId(matchedRule.id)}
              className="h-8 text-xs rounded-lg cursor-pointer"
            >
              Omitir
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleApply}
              className="h-8 rounded-lg px-3 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Aceptar y completar</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
