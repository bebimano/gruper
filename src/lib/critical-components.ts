export interface CriticalHoursReading {
  date: string; // ISO
  hours: number;
  note?: string;
  reportId?: string;
}

export interface CriticalComponentItem {
  id: string;
  enabled: boolean;
  clientName: string;
  machineName: string;
  componentName: string;
  /** Opcional: material/repuesto del catálogo de stock */
  materialCode?: string;
  materialName?: string;
  /** Vida útil fija en horas (p. ej. 4000 u 8000) */
  lifespanHours: number;
  /** Horas que marcaba el horómetro cuando se cambió / instaló */
  lastResetHours: number;
  /** Horas actuales registradas del horómetro */
  currentHours: number;
  /** Aviso preventivo cuando resten <= N horas (p. ej. 200) */
  warningThresholdHours: number;
  notifyPopup: boolean;
  notifyEmail: boolean;
  notifyEmails?: string;
  notifyWhatsapp: boolean;
  whatsappPhone?: string;
  lastUpdatedAt: string;
  lastAlertSentAt?: string;
  history?: CriticalHoursReading[];
}

export interface CriticalComponentStatus {
  hoursUsed: number;
  nextChangeAt: number;
  remainingHours: number;
  percentUsed: number;
  isWarning: boolean;
  isOverdue: boolean;
}

export function computeCriticalStatus(item: CriticalComponentItem): CriticalComponentStatus {
  const lifespan = Math.max(1, Number(item.lifespanHours) || 0);
  const reset = Math.max(0, Number(item.lastResetHours) || 0);
  const current = Math.max(0, Number(item.currentHours) || 0);
  const threshold = Math.max(0, Number(item.warningThresholdHours) || 0);

  const hoursUsed = Math.max(0, current - reset);
  const nextChangeAt = reset + lifespan;
  const remainingHours = Math.round((nextChangeAt - current) * 10) / 10;
  const percentUsed = Math.min(100, Math.max(0, Math.round((hoursUsed / lifespan) * 100)));
  const isOverdue = remainingHours <= 0;
  const isWarning = isOverdue || remainingHours <= threshold;

  return {
    hoursUsed: Math.round(hoursUsed * 10) / 10,
    nextChangeAt,
    remainingHours,
    percentUsed,
    isWarning,
    isOverdue,
  };
}

export function buildMaintenanceAlertMessage(item: CriticalComponentItem): string {
  const st = computeCriticalStatus(item);
  const mat =
    item.materialCode || item.materialName
      ? ` · Repuesto: ${[item.materialCode, item.materialName].filter(Boolean).join(" — ")}`
      : "";
  const machineLabel = item.machineName ? ` de la máquina ${item.machineName}` : "";
  const clientLabel = item.clientName ? ` (${item.clientName})` : "";

  if (st.isOverdue) {
    return `${item.componentName}${machineLabel}${clientLabel} ha superado su vida útil por ${Math.abs(st.remainingHours)} h (Horómetro: ${item.currentHours} h / Cambio previsto: ${st.nextChangeAt} h)${mat}.`;
  }
  return `${item.componentName}${machineLabel}${clientLabel} está a ${st.remainingHours} h del cambio (Horómetro: ${item.currentHours} h / Cambio previsto: ${st.nextChangeAt} h)${mat}.`;
}

export function buildWhatsAppUrl(phone: string | undefined, message: string): string {
  const cleanDigits = (phone || "").replace(/[^\d]/g, "");
  const encoded = encodeURIComponent(message);
  return cleanDigits ? `https://wa.me/${cleanDigits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export const CRITICAL_COMPONENT_PRESETS = [
  { name: "Columnas de zeolita (concentrador O₂)", lifespanHours: 8000, warningThresholdHours: 200 },
  { name: "Filtros concentrador de oxígeno", lifespanHours: 4000, warningThresholdHours: 200 },
  { name: "Válvulas de retención de ozono", lifespanHours: 4000, warningThresholdHours: 200 },
  { name: "Electrodos", lifespanHours: 8000, warningThresholdHours: 250 },
  { name: "Membranas / juntas bomba", lifespanHours: 4000, warningThresholdHours: 200 },
];
