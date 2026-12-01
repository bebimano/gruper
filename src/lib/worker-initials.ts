import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getWorkerInitialsServer } from "@/lib/reports.functions";

const LOCAL_STORAGE_KEY = "gruper_worker_initials_cache";

function getLocalCache(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function setLocalCache(map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

/**
 * Formats a report number: [INICIALES][AÑO 2 DIGITOS][0001]
 * Example: initials "BM", year 2026, num 1 => "BM260001"
 */
export function formatReportNumber(
  initials?: string | null,
  yearOrDate?: string | number | Date | null,
  num?: number | string | null
): string {
  if (num === null || num === undefined || num === "") return "";
  const n = typeof num === "number" ? num : parseInt(String(num), 10);
  if (isNaN(n)) return String(num);

  let year = new Date().getFullYear();
  if (yearOrDate) {
    if (typeof yearOrDate === "number" && yearOrDate > 1900 && yearOrDate < 2100) {
      year = yearOrDate;
    } else if (yearOrDate instanceof Date) {
      if (!isNaN(yearOrDate.getTime())) year = yearOrDate.getFullYear();
    } else {
      const parsed = new Date(yearOrDate as string);
      if (!isNaN(parsed.getTime()) && parsed.getFullYear() > 1900) {
        year = parsed.getFullYear();
      }
    }
  }

  const cleanInit = (initials || "").trim().toUpperCase();
  const year2Digits = String(year).slice(-2);
  const seq = String(n).padStart(4, "0");
  return cleanInit ? `${cleanInit}${year2Digits}${seq}` : `${year2Digits}${seq}`;
}

export type WorkerProfileInfo = {
  id: string;
  username: string;
  initials: string;
};

/**
 * Hook to query all worker profiles and their initials.
 * Uses a server function (supabaseAdmin) so RLS never blocks non-admin workers.
 */
export function useWorkerInitials() {
  const fetchInitials = useServerFn(getWorkerInitialsServer);

  const query = useQuery({
    queryKey: ["worker-initials"],
    staleTime: 60 * 1000, // cache 1 min
    queryFn: async () => {
      try {
        const res = await fetchInitials();
        const map = res?.map ?? {};
        const list = (res?.list ?? []) as WorkerProfileInfo[];
        setLocalCache(map);
        return { list, map };
      } catch (error) {
        console.warn("Error fetching worker initials from server:", error);
        return { list: [] as WorkerProfileInfo[], map: getLocalCache() };
      }
    },
  });

  const getInitials = (userId?: string, fallbackUsername?: string): string => {
    if (userId) {
      const fromQuery = query.data?.map[userId];
      if (fromQuery) return fromQuery.toUpperCase();
      const fromCache = getLocalCache()[userId];
      if (fromCache) return fromCache.toUpperCase();
    }
    if (fallbackUsername) {
      const target = fallbackUsername.trim().toLowerCase();
      const matched = query.data?.list.find((w) => w.username.trim().toLowerCase() === target);
      if (matched?.initials) return matched.initials.toUpperCase();
      return fallbackUsername.slice(0, 2).toUpperCase();
    }
    return "";
  };

  return {
    ...query,
    getInitials,
    workerList: query.data?.list ?? [],
    initialsMap: query.data?.map ?? {},
  };
}

/**
 * Saves worker initials via a server function (persists in client_equipment).
 */
export async function saveWorkerInitials(
  userId: string,
  initials: string,
  serverFn: (args: { data: { userId: string; initials: string } }) => Promise<any>
) {
  const clean = initials.trim().toUpperCase();

  // Persist to server first so local cache never diverges on error
  await serverFn({ data: { userId, initials: clean } });

  const cache = getLocalCache();
  cache[userId] = clean;
  setLocalCache(cache);
  return clean;
}
