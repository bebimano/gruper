export type SmartFieldType =
  | "serial_new"
  | "serial_old"
  | "work_hours"
  | "ownership"
  | "notes"
  | "presion_entrada_venturi"
  | "presion_salida_venturi"
  | "aspiracion"
  | "pureza"
  | "litros_minuto";

export const SMART_FIELD_OPTIONS: Array<{
  id: SmartFieldType;
  label: string;
  shortLabel: string;
}> = [
  { id: "serial_new", label: "Nº de serie / nuevo", shortLabel: "Nº de serie" },
  { id: "serial_old", label: "Nº de serie retirado", shortLabel: "N/S retirado" },
  { id: "work_hours", label: "Horas de trabajo", shortLabel: "Horas trabajo" },
  { id: "ownership", label: "Propiedad (Gruper / Cliente)", shortLabel: "Gruper / Cliente" },
  { id: "presion_entrada_venturi", label: "Presión entrada Venturi", shortLabel: "P. entrada Venturi" },
  { id: "presion_salida_venturi", label: "Presión salida Venturi", shortLabel: "P. salida Venturi" },
  { id: "aspiracion", label: "Aspiración", shortLabel: "Aspiración" },
  { id: "pureza", label: "Pureza", shortLabel: "Pureza" },
  { id: "litros_minuto", label: "Litros por minuto", shortLabel: "L/min" },
  { id: "notes", label: "Observación / detalle", shortLabel: "Detalle extra" },
];

export interface SmartKeywordRule {
  id: string;
  enabled: boolean;
  keywords: string[];
  title: string;
  fields: SmartFieldType[];
}

export interface SmartKeywordsConfig {
  rules: SmartKeywordRule[];
  applyToAll: boolean;
  enabledUserIds: string[];
}

export const DEFAULT_SMART_KEYWORDS_CONFIG: SmartKeywordsConfig = {
  rules: [
    {
      id: "cambio-bomba",
      enabled: true,
      keywords: ["cambio bomba", "cambio de bomba", "sustitucion bomba"],
      title: "Cambio de bomba",
      fields: ["serial_new", "serial_old", "ownership"],
    },
    {
      id: "revision-concentrador",
      enabled: true,
      keywords: ["revision concentrador", "concentrador oxigeno", "revision de concentrador"],
      title: "Revisión de concentrador de oxígeno",
      fields: ["serial_new", "work_hours", "ownership"],
    },
  ],
  applyToAll: true,
  enabledUserIds: [],
};

export function normalizeKeywordText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function findMatchingKeywordRule(
  text: string,
  rules: SmartKeywordRule[]
): SmartKeywordRule | null {
  const clean = normalizeKeywordText(text);
  if (clean.length < 3) return null;
  // Si ya contiene el bloque formateado [...], no volver a desplegar la tarjeta
  if (/\[[^\]]+\]/.test(text)) return null;

  for (const rule of rules) {
    if (!rule.enabled) continue;
    for (const kw of rule.keywords) {
      const normKw = normalizeKeywordText(kw);
      if (normKw.length >= 3 && clean.includes(normKw)) {
        return rule;
      }
    }
  }
  return null;
}

export interface SmartFieldValues {
  serial_new?: string;
  serial_old?: string;
  work_hours?: string;
  ownership?: "Gruper" | "Cliente" | "";
  presion_entrada_venturi?: string;
  presion_salida_venturi?: string;
  aspiracion?: string;
  pureza?: string;
  litros_minuto?: string;
  notes?: string;
}

export function formatSmartCompletion(
  rule: SmartKeywordRule,
  values: SmartFieldValues,
  currentText: string
): string {
  const parts: string[] = [];

  const sNew = values.serial_new?.trim();
  const sOld = values.serial_old?.trim();
  const hasOldField = rule.fields.includes("serial_old");

  if (sNew) {
    parts.push(hasOldField && sOld ? `N/S nuevo: ${sNew}` : `N/S: ${sNew}`);
  }
  if (sOld) {
    parts.push(`N/S retirado: ${sOld}`);
  }
  if (values.work_hours?.trim()) {
    const rawH = values.work_hours.trim();
    const formattedH = /\bh\b/i.test(rawH) ? rawH : `${rawH} h`;
    parts.push(`Horas de funcionamiento: ${formattedH}`);
  }
  if (values.presion_entrada_venturi?.trim()) {
    parts.push(`Presión entrada Venturi: ${values.presion_entrada_venturi.trim()}`);
  }
  if (values.presion_salida_venturi?.trim()) {
    parts.push(`Presión salida Venturi: ${values.presion_salida_venturi.trim()}`);
  }
  if (values.aspiracion?.trim()) {
    parts.push(`Aspiración: ${values.aspiracion.trim()}`);
  }
  if (values.pureza?.trim()) {
    const rawP = values.pureza.trim();
    parts.push(`Pureza: ${rawP.includes("%") ? rawP : `${rawP}%`}`);
  }
  if (values.litros_minuto?.trim()) {
    const rawL = values.litros_minuto.trim();
    parts.push(`Caudal: ${/l\/m|lpm/i.test(rawL) ? rawL : `${rawL} L/min`}`);
  }
  if (values.ownership) {
    parts.push(`Propiedad: ${values.ownership}`);
  }
  if (values.notes?.trim()) {
    parts.push(values.notes.trim());
  }

  const baseTitle = rule.title.trim() || currentText.trim();
  if (parts.length === 0) return baseTitle;
  return `${baseTitle} [${parts.join(" | ")}]`;
}

export function parseSmartKeywordsConfig(raw?: string | null): SmartKeywordsConfig {
  if (!raw) return DEFAULT_SMART_KEYWORDS_CONFIG;
  try {
    const parsed = JSON.parse(raw);
    const validFieldSet = new Set<string>(SMART_FIELD_OPTIONS.map((f) => f.id));
    const rules: SmartKeywordRule[] = Array.isArray(parsed?.rules)
      ? parsed.rules
          .filter((r: any) => r && typeof r === "object")
          .map((r: any, idx: number) => ({
            id: typeof r.id === "string" && r.id ? r.id : `rule-${idx + 1}`,
            enabled: typeof r.enabled === "boolean" ? r.enabled : true,
            keywords: Array.isArray(r.keywords)
              ? r.keywords.map((k: unknown) => String(k).trim()).filter(Boolean)
              : [],
            title: String(r.title || "").trim() || "Trabajo realizado",
            fields: Array.isArray(r.fields)
              ? r.fields.filter((f: unknown): f is SmartFieldType =>
                  typeof f === "string" && validFieldSet.has(f)
                )
              : ["serial_new"],
          }))
      : DEFAULT_SMART_KEYWORDS_CONFIG.rules;

    return {
      rules,
      applyToAll: typeof parsed?.applyToAll === "boolean" ? parsed.applyToAll : true,
      enabledUserIds: Array.isArray(parsed?.enabledUserIds)
        ? parsed.enabledUserIds.filter((id: unknown) => typeof id === "string")
        : [],
    };
  } catch {
    return DEFAULT_SMART_KEYWORDS_CONFIG;
  }
}
