import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { checkMyAveriasAccess } from "@/lib/averias.functions";
import { checkMyJobCreationAccess } from "@/lib/jobs.functions";
import { getMyExtraPermissions } from "@/lib/users.functions";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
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

      return {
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
    },
  });
}
