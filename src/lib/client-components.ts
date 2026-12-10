import { normalizeKeywordText } from "./smart-keywords";

export interface ComponentTypeDef {
  id: string;
  name: string;
  keywords: string[];
  autoSave: boolean;
  enabled: boolean;
}

export interface ClientComponentsConfig {
  types: ComponentTypeDef[];
  applyToAllClients: boolean;
  enabledClients: string[]; // normalized lowercase client names when applyToAllClients is false
  disabledClients: string[]; // normalized lowercase client names when applyToAllClients is true
}

export interface ClientSavedComponent {
  id: string;
  componentTypeId: string;
  componentName: string;
  serialNumber: string;
  workHours?: string;
  ownership?: string;
  lastAction?: string;
  lastReportId?: string;
  updatedAt: string;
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
      autoSave: true,
      enabled: true,
    },
  ],
  applyToAllClients: true,
  enabledClients: [],
  disabledClients: [],
};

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

/**
 * Extrae Nº de serie, horas de funcionamiento y propiedad de una línea de trabajo.
 * Soporta el formato inteligente `[N/S: ... | Horas de funcionamiento: ... | Propiedad: ...]`
 * así como escritura libre como `n/s 1234`, `serie: ABC`, `4850 h`, etc.
 */
export function extractComponentDetailsFromLine(
  text: string,
  typeDef: ComponentTypeDef,
  reportId?: string
): Omit<ClientSavedComponent, "id" | "updatedAt"> | null {
  const raw = text.trim();
  if (!raw) return null;

  let serialNumber = "";
  const nsMatch =
    raw.match(/N\/S(?:\s+nuevo)?:\s*([^|\]]+)/i) ||
    raw.match(/(?:n[º°]?\s*(?:de\s*)?serie|n\/s|serie)\s*[:=]?\s*([A-Za-z0-9\-_/]+)/i);
  if (nsMatch?.[1]) {
    serialNumber = nsMatch[1].trim();
  }

  let workHours = "";
  const hoursMatch =
    raw.match(/Horas(?:\s+de\s+funcionamiento)?:\s*([^|\]]+)/i) ||
    raw.match(/(\d+(?:[.,]\d+)?\s*(?:h|horas))\b/i);
  if (hoursMatch?.[1]) {
    workHours = hoursMatch[1].trim();
  }

  let ownership = "";
  const ownerMatch = raw.match(/Propiedad:\s*(Gruper|Cliente)/i);
  if (ownerMatch?.[1]) {
    ownership = ownerMatch[1].trim();
  }

  // Si no hay ni nº de serie ni horas, no guardamos ruido vacío salvo que haya una acción clara con serial
  if (!serialNumber && !workHours) {
    return null;
  }

  return {
    componentTypeId: typeDef.id,
    componentName: typeDef.name,
    serialNumber: serialNumber || "Sin N/S",
    workHours: workHours || undefined,
    ownership: ownership || undefined,
    lastAction: raw,
    lastReportId: reportId,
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
            autoSave: typeof t.autoSave === "boolean" ? t.autoSave : true,
            enabled: typeof t.enabled === "boolean" ? t.enabled : true,
          }))
      : DEFAULT_CLIENT_COMPONENTS_CONFIG.types;

    return {
      types,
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
