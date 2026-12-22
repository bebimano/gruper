import { normalizeKeywordText } from "./smart-keywords";

export interface ComponentVariableDef {
  id: string;
  label: string;
  unit?: string;
  builtIn?: boolean;
}

export const BUILTIN_COMPONENT_VARIABLES: ComponentVariableDef[] = [
  { id: "numero_serie", label: "Nº de serie", builtIn: true },
  { id: "horas_trabajo", label: "Horas de trabajo", unit: "h", builtIn: true },
  { id: "pureza", label: "Pureza", unit: "%", builtIn: true },
  { id: "presion_entrada_venturi", label: "Presión entrada Venturi", unit: "bar", builtIn: true },
  { id: "presion_salida_venturi", label: "Presión salida Venturi", unit: "bar", builtIn: true },
  { id: "consumo_bomba", label: "Consumo bomba", builtIn: true },
  { id: "modelo_bomba", label: "Modelo bomba", builtIn: true },
  { id: "consumo_amperios", label: "Consumo amperios", unit: "A", builtIn: true },
  { id: "propiedad", label: "Propiedad (Gruper / Cliente)", builtIn: true },
];

export interface ComponentTypeDef {
  id: string;
  name: string;
  keywords: string[];
  fields: string[];
  autoSave: boolean;
  enabled: boolean;
}

export interface ClientComponentsConfig {
  types: ComponentTypeDef[];
  customVariables: ComponentVariableDef[];
  applyToAllClients: boolean;
  enabledClients: string[]; // normalized lowercase client names when applyToAllClients is false
  disabledClients: string[]; // normalized lowercase client names when applyToAllClients is true
}

export interface ClientComponentReading {
  date: string;
  workHours?: string;
  ownership?: string;
  variables?: Record<string, string>;
  action?: string;
  reportId?: string;
}

export interface ClientSavedComponent {
  id: string;
  componentTypeId: string;
  componentName: string;
  serialNumber: string;
  workHours?: string;
  ownership?: string;
  variables?: Record<string, string>;
  lastAction?: string;
  lastReportId?: string;
  updatedAt: string;
  history?: ClientComponentReading[];
}

export const DEFAULT_CLIENT_COMPONENTS_CONFIG: ClientComponentsConfig = {
  types: [
    {
      id: "concentrador_oxigeno",
      name: "Concentradores de Oxígeno",
      keywords: [
        "concentrador",
        "concentrador oxigeno",
        "concentrador de oxigeno",
        "revision concentrador",
      ],
      fields: ["numero_serie", "horas_trabajo", "pureza", "propiedad"],
      autoSave: true,
      enabled: true,
    },
    {
      id: "bomba_recirculacion",
      name: "Bomba de Recirculación",
      keywords: [
        "bomba",
        "bomba recirculacion",
        "bomba recirculado",
        "cambio bomba",
        "cambio de bomba",
      ],
      fields: [
        "numero_serie",
        "modelo_bomba",
        "consumo_bomba",
        "consumo_amperios",
        "horas_trabajo",
        "propiedad",
      ],
      autoSave: true,
      enabled: true,
    },
  ],
  customVariables: [],
  applyToAllClients: true,
  enabledClients: [],
  disabledClients: [],
};

export function getAllComponentVariables(
  customVariables: ComponentVariableDef[] = []
): ComponentVariableDef[] {
  return [...BUILTIN_COMPONENT_VARIABLES, ...customVariables];
}

export function normalizeClientKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isClientComponentsEnabledForClient(
  config: ClientComponentsConfig,
  clientName?: string | null
): boolean {
  const key = normalizeClientKey(clientName || "");
  if (!key) return false;
  if (config.applyToAllClients) {
    return !config.disabledClients.includes(key);
  }
  return config.enabledClients.includes(key);
}

export function matchComponentTypeForText(
  text: string,
  types: ComponentTypeDef[]
): ComponentTypeDef | null {
  const norm = normalizeKeywordText(text);
  if (norm.length < 3) return null;
  for (const t of types) {
    if (!t.enabled) continue;
    for (const kw of t.keywords) {
      const nkw = normalizeKeywordText(kw);
      if (nkw.length >= 3 && norm.includes(nkw)) {
        return t;
      }
    }
  }
  return null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractByLabel(raw: string, label: string): string {
  const re = new RegExp(`${escapeRegExp(label)}\\s*:\\s*([^|\\]]+)`, "i");
  const m = raw.match(re);
  return m?.[1]?.trim() || "";
}

/**
 * Extrae únicamente las variables configuradas para el componente desde una línea de trabajo.
 */
export function extractComponentDetailsFromLine(
  text: string,
  typeDef: ComponentTypeDef,
  allVariables: ComponentVariableDef[],
  reportId?: string
): Omit<ClientSavedComponent, "id" | "updatedAt"> | null {
  const raw = text.trim();
  if (!raw) return null;

  const selectedFields = new Set(
    typeDef.fields?.length ? typeDef.fields : ["numero_serie", "horas_trabajo", "propiedad"]
  );
  const variables: Record<string, string> = {};

  let serialNumber = "";
  if (selectedFields.has("numero_serie")) {
    const nsMatch =
      raw.match(/N\/S(?:\s+nuevo)?:\s*([^|\]]+)/i) ||
      raw.match(/(?:n[º°]?\s*(?:de\s*)?serie|n\/s|serie)\s*[:=]?\s*([A-Za-z0-9\-_/]+)/i);
    if (nsMatch?.[1]) {
      serialNumber = nsMatch[1].trim();
      variables["numero_serie"] = serialNumber;
    }
  }

  let workHours = "";
  if (selectedFields.has("horas_trabajo")) {
    const hoursMatch =
      raw.match(/Horas(?:\s+de\s+funcionamiento|\s+de\s+trabajo)?:\s*([^|\]]+)/i) ||
      raw.match(/(\d+(?:[.,]\d+)?\s*(?:h|horas))\b/i);
    if (hoursMatch?.[1]) {
      workHours = hoursMatch[1].trim();
      variables["horas_trabajo"] = workHours;
    }
  }

  if (selectedFields.has("pureza")) {
    const m = raw.match(/Pureza\s*[:=]?\s*([^|\]]+)/i);
    if (m?.[1]) variables["pureza"] = m[1].trim();
  }

  if (selectedFields.has("presion_entrada_venturi")) {
    const m = raw.match(/Presi[oó]n\s+entrada\s+Venturi\s*[:=]?\s*([^|\]]+)/i);
    if (m?.[1]) variables["presion_entrada_venturi"] = m[1].trim();
  }

  if (selectedFields.has("presion_salida_venturi")) {
    const m = raw.match(/Presi[oó]n\s+salida\s+Venturi\s*[:=]?\s*([^|\]]+)/i);
    if (m?.[1]) variables["presion_salida_venturi"] = m[1].trim();
  }

  if (selectedFields.has("consumo_bomba")) {
    const m = raw.match(/Consumo\s+bomba\s*[:=]?\s*([^|\]]+)/i);
    if (m?.[1]) variables["consumo_bomba"] = m[1].trim();
  }

  if (selectedFields.has("modelo_bomba")) {
    const m = raw.match(/Modelo\s+bomba\s*[:=]?\s*([^|\]]+)/i);
    if (m?.[1]) variables["modelo_bomba"] = m[1].trim();
  }

  if (selectedFields.has("consumo_amperios")) {
    const m =
      raw.match(/Consumo\s+amperios\s*[:=]?\s*([^|\]]+)/i) ||
      raw.match(/(\d+(?:[.,]\d+)?\s*(?:A|amp|amperios))\b/i);
    if (m?.[1]) variables["consumo_amperios"] = m[1].trim();
  }

  let ownership = "";
  if (selectedFields.has("propiedad")) {
    const ownerMatch = raw.match(/Propiedad:\s*(Gruper|Cliente)/i);
    if (ownerMatch?.[1]) {
      ownership = ownerMatch[1].trim();
      variables["propiedad"] = ownership;
    }
  }

  // Extraer variables personalizadas por su nombre (ej. "Temperatura: 25°C")
  for (const v of allVariables) {
    if (v.builtIn || !selectedFields.has(v.id)) continue;
    const found = extractByLabel(raw, v.label);
    if (found) variables[v.id] = found;
  }

  if (Object.keys(variables).length === 0) {
    return null;
  }

  return {
    componentTypeId: typeDef.id,
    componentName: typeDef.name,
    serialNumber: serialNumber || "Sin N/S",
    ...(workHours ? { workHours } : {}),
    ...(ownership ? { ownership } : {}),
    variables,
    lastAction: raw,
    ...(reportId ? { lastReportId: reportId } : {}),
  };
}

export function parseClientComponentsConfig(raw?: string | null): ClientComponentsConfig {
  if (!raw) return DEFAULT_CLIENT_COMPONENTS_CONFIG;
  try {
    const parsed = JSON.parse(raw);
    const types: ComponentTypeDef[] = Array.isArray(parsed?.types)
      ? parsed.types
          .filter((t: any) => t && typeof t === "object")
          .map((t: any, idx: number) => ({
            id: typeof t.id === "string" && t.id ? t.id : `comp-${idx + 1}`,
            name: String(t.name || "").trim() || `Componente ${idx + 1}`,
            keywords: Array.isArray(t.keywords)
              ? t.keywords.map((k: unknown) => String(k).trim()).filter(Boolean)
              : [],
            fields: Array.isArray(t.fields)
              ? t.fields.map((f: unknown) => String(f)).filter(Boolean)
              : DEFAULT_CLIENT_COMPONENTS_CONFIG.types[idx]?.fields ?? [
                  "numero_serie",
                  "horas_trabajo",
                  "propiedad",
                ],
            autoSave: typeof t.autoSave === "boolean" ? t.autoSave : true,
            enabled: typeof t.enabled === "boolean" ? t.enabled : true,
          }))
      : DEFAULT_CLIENT_COMPONENTS_CONFIG.types;

    const customVariables: ComponentVariableDef[] = Array.isArray(parsed?.customVariables)
      ? parsed.customVariables
          .filter((v: any) => v && typeof v === "object" && v.label)
          .map((v: any, idx: number) => ({
            id: typeof v.id === "string" && v.id ? v.id : `var-${idx + 1}`,
            label: String(v.label).trim(),
            unit: v.unit ? String(v.unit).trim() : undefined,
            builtIn: false,
          }))
      : [];

    return {
      types,
      customVariables,
      applyToAllClients:
        typeof parsed?.applyToAllClients === "boolean" ? parsed.applyToAllClients : true,
      enabledClients: Array.isArray(parsed?.enabledClients)
        ? parsed.enabledClients.map((c: unknown) => normalizeClientKey(String(c))).filter(Boolean)
        : [],
      disabledClients: Array.isArray(parsed?.disabledClients)
        ? parsed.disabledClients.map((c: unknown) => normalizeClientKey(String(c))).filter(Boolean)
        : [],
    };
  } catch {
    return DEFAULT_CLIENT_COMPONENTS_CONFIG;
  }
}
