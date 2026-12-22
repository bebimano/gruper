export interface CriticalHoursReading {
  date: string; // ISO
  hours: number;
  note?: string;
  reportId?: string;
}

export interface CriticalMaterialItem {
  code: string;
  name: string;
  qty?: string;
}

export interface CriticalComponentItem {
  id: string;
  enabled: boolean;
  clientName: string;
  machineName: string;
  componentName: string;
  /** Lista de materiales / repuestos del catálogo de stock */
  materials?: CriticalMaterialItem[];
  /** Compatibilidad con registros anteriores de un único material */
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
  /** IDs de usuarios del portal (profiles.id) autorizados a ver este componente en su pantalla principal */
  visibleToUserIds?: string[];
  /** Detalles o notas escritas en Admin para mostrar al cliente al pulsar en el elemento */
  details?: string;
  /** Estado del temporizador automático de cuenta atrás en tiempo real */
  timerRunning?: boolean;
  timerStartedAt?: string;
  timerElapsedSeconds?: number;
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

export function formatHoursHMS(hours: number): string {
  const absSec = Math.max(0, Math.round(Math.abs(Number(hours) || 0) * 3600));
  const h = Math.floor(absSec / 3600);
  const m = Math.floor((absSec % 3600) / 60);
  const s = absSec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function computeCriticalStatus(
  item: CriticalComponentItem,
  nowMs: number = Date.now()
): CriticalComponentStatus {
  const lifespan = Math.max(1, Number(item.lifespanHours) || 0);
  const reset = Math.max(0, Number(item.lastResetHours) || 0);
  const baseCurrent = Math.max(0, Number(item.currentHours) || 0);
  const threshold = Math.max(0, Number(item.warningThresholdHours) || 0);

  const runningSec =
    item.timerRunning && item.timerStartedAt
      ? Math.max(0, (nowMs - Date.parse(item.timerStartedAt)) / 1000)
      : 0;
  const totalTimerSec = Math.max(0, Number(item.timerElapsedSeconds) || 0) + runningSec;
  const current = baseCurrent + totalTimerSec / 3600;

  const hoursUsed = Math.max(0, current - reset);
  const nextChangeAt = reset + lifespan;
  const remainingHours = nextChangeAt - current;
  const percentUsed = Math.min(100, Math.max(0, Math.round((hoursUsed / lifespan) * 100)));
  const isOverdue = remainingHours <= 0;
  const isWarning = isOverdue || remainingHours <= threshold;

  return {
    hoursUsed,
    nextChangeAt,
    remainingHours,
    percentUsed,
    isWarning,
    isOverdue,
  };
}

export function getItemMaterials(item: CriticalComponentItem): CriticalMaterialItem[] {
  if (Array.isArray(item.materials) && item.materials.length > 0) {
    return item.materials.filter((m) => m.code?.trim() || m.name?.trim());
  }
  if (item.materialCode?.trim() || item.materialName?.trim()) {
    return [{ code: item.materialCode ?? "", name: item.materialName ?? "", qty: "1" }];
  }
  return [];
}

export function buildMaintenanceAlertMessage(item: CriticalComponentItem): string {
  const st = computeCriticalStatus(item);
  const mats = getItemMaterials(item);
  const mat =
    mats.length > 0
      ? ` · Repuestos: ${mats
          .map((m) => {
            const label = [m.code, m.name].filter(Boolean).join(" — ");
            return m.qty && m.qty !== "1" ? `${m.qty}x ${label}` : label;
          })
          .join(", ")}`
      : "";
  const machineLabel = item.machineName ? ` de la máquina ${item.machineName}` : "";
  const clientLabel = item.clientName ? ` (${item.clientName})` : "";

  if (st.isOverdue) {
    return `${item.componentName}${machineLabel}${clientLabel} ha superado su vida útil por ${formatHoursHMS(st.remainingHours)} (Horómetro: ${formatHoursHMS(item.currentHours)} / Cambio previsto: ${formatHoursHMS(st.nextChangeAt)})${mat}.`;
  }
  return `${item.componentName}${machineLabel}${clientLabel} está a ${formatHoursHMS(st.remainingHours)} del cambio (Horómetro: ${formatHoursHMS(item.currentHours)} / Cambio previsto: ${formatHoursHMS(st.nextChangeAt)})${mat}.`;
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
