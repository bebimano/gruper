import type { WorkReport } from "./work-report";

const OFFLINE_QUEUE_KEY = "gruper_offline_reports_v1";
const CACHED_LIST_KEY = "gruper_cached_reports_list_v1";
const CACHED_SINGLE_KEY = "gruper_cached_single_reports_v1";

export interface OfflineReportItem {
  localId: string;
  remoteId?: string;
  userId: string;
  creatorName: string;
  creatorInitials: string;
  report: WorkReport;
  closed: boolean;
  pendingSync: boolean;
  pendingEmail: boolean;
  createdAt: string;
  updatedAt: string;
}

export function isOfflineError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/failed to fetch|networkerror|load failed|network request failed|timeout|offline|err_internet_disconnected|err_network_changed/i.test(msg)) {
    return true;
  }
  return false;
}

function notifyQueueChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("gruper:offline-queue-updated"));
  }
}

export function getOfflineReports(): OfflineReportItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getOfflineReportById(id: string): OfflineReportItem | null {
  const list = getOfflineReports();
  return list.find((item) => item.localId === id || item.remoteId === id) ?? null;
}

export function upsertOfflineReport(item: OfflineReportItem): void {
  if (typeof window === "undefined") return;
  try {
    const list = getOfflineReports();
    const idx = list.findIndex(
      (x) => x.localId === item.localId || (item.remoteId && x.remoteId === item.remoteId)
    );
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.unshift(item);
    }
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
    notifyQueueChange();
  } catch (e) {
    console.warn("No se pudo guardar parte en caché offline:", e);
  }
}

export function removeOfflineReport(localId: string): void {
  if (typeof window === "undefined") return;
  try {
    const list = getOfflineReports().filter(
      (x) => x.localId !== localId && x.remoteId !== localId
    );
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
    notifyQueueChange();
  } catch {}
}

export function cacheReportsList(list: any[]): void {
  if (typeof window === "undefined") return;
  try {
    // Guardar los últimos 100 partes sin fotos base64 pesadas en el listado
    const compact = list.slice(0, 100).map((r) => ({
      ...r,
      data: r?.data ? { ...r.data, fotos: [], firma: r.data.firma ? "1" : "" } : {},
    }));
    localStorage.setItem(CACHED_LIST_KEY, JSON.stringify(compact));
  } catch {}
}

export function getCachedReportsList(): any[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CACHED_LIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function cacheSingleReport(id: string, row: any): void {
  if (typeof window === "undefined" || !row) return;
  try {
    const raw = localStorage.getItem(CACHED_SINGLE_KEY);
    const map: Record<string, any> = raw ? JSON.parse(raw) : {};
    map[id] = row;
    // Mantener máximo 20 partes cacheados para no saturar localStorage
    const keys = Object.keys(map);
    const oldestKey = keys[0];
    if (keys.length > 20 && oldestKey) {
      delete map[oldestKey];
    }
    localStorage.setItem(CACHED_SINGLE_KEY, JSON.stringify(map));
  } catch {}
}

export function getCachedSingleReport(id: string): any | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHED_SINGLE_KEY);
    const map: Record<string, any> = raw ? JSON.parse(raw) : {};
    return map[id] ?? null;
  } catch {
    return null;
  }
}
