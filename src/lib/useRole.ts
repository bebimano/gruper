import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getMySessionProfileServer } from "@/lib/users.functions";

const ME_CACHE_KEY = "gruper_cached_me";

function getCachedMe() {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(ME_CACHE_KEY);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

export function clearCachedMe() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(ME_CACHE_KEY);
  } catch {}
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    placeholderData: () => getCachedMe(),
    queryFn: async () => {
      try {
        const { data: sess } = await supabase.auth.getSession();
        if (!sess.session?.user) {
          return null;
        }
        const result = await getMySessionProfileServer();
        try {
          localStorage.setItem(ME_CACHE_KEY, JSON.stringify(result));
        } catch {}
        return result;
      } catch {
        return getCachedMe() ?? null;
      }
    },
  });
}
