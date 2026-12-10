import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { checkMyAveriasAccess } from "@/lib/averias.functions";
import { checkMyJobCreationAccess } from "@/lib/jobs.functions";
import { getMyExtraPermissions } from "@/lib/users.functions";

const ME_CACHE_KEY = "gruper_cached_me";

function getCachedMe() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ME_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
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
    queryFn: async () => {
      try {
        const { data: u, error: authErr } = await supabase.auth.getUser();
        if (authErr || !u.user) {
          // Si estamos offline, comprobar sesión local o caché de perfil
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            const cached = getCachedMe();
            if (cached) return cached;
          }
          const { data: sess } = await supabase.auth.getSession();
          if (sess.session?.user) {
            const cached = getCachedMe();
            if (cached && cached.id === sess.session.user.id) return cached;
          }
          return null;
        }

        const [{ data: roles }, { data: profile }, averiasAccess, jobsAccess, extraPerms] = await Promise.all([
          supabase.from("user_roles").select("role").eq("user_id", u.user.id),
          supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
          checkMyAveriasAccess().catch((err) => {
            console.warn("Error comprobando acceso a averias:", err);
            return { canAverias: false, isAdmin: false };
          }),
          checkMyJobCreationAccess().catch((err) => {
            console.warn("Error comprobando acceso a creacion de trabajos:", err);
            return { canCreateJobs: false, isAdmin: false };
          }),
          getMyExtraPermissions().catch((err) => {
            console.warn("Error comprobando permisos extra:", err);
            return { isAdmin: false, canStock: false, canCreateClients: false, canMachineHistory: false };
          }),
        ]);
        const isAdmin =
          !!roles?.some((r) => r.role === "admin") ||
          averiasAccess.isAdmin ||
          jobsAccess.isAdmin ||
          extraPerms.isAdmin;
        const p = profile as any;
        const canAverias = isAdmin || averiasAccess.canAverias || !!p?.can_averias;
        const canCreateJobs = isAdmin || jobsAccess.canCreateJobs || !!p?.can_create_jobs;
        const canStock = isAdmin || extraPerms.canStock;
        const canCreateClients = isAdmin || extraPerms.canCreateClients;
        const canMachineHistory = isAdmin || extraPerms.canMachineHistory;

        const result = {
          id: u.user.id,
          username: p?.username ?? "",
          isAdmin,
          canReports: isAdmin || !!p?.can_work_reports,
          canRequestEdit: !!p?.can_request_edit,
          canViewAllReports: isAdmin || !!p?.can_view_all_reports,
          canAverias,
          canCreateJobs,
          canStock,
          canCreateClients,
          canMachineHistory,
        };

        try {
          localStorage.setItem(ME_CACHE_KEY, JSON.stringify(result));
        } catch {}

        return result;
      } catch {
        const cached = getCachedMe();
        if (cached) return cached;
        return null;
      }
    },
  });
}
