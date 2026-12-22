import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Fetches the list of work reports for the authenticated user.
 * - If user is admin OR has can_view_all_reports = true, returns all reports from all workers.
 * - Otherwise returns only reports created by this user.
 */
export const getReportsList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    // Check admin role
    const { data: roleData } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    const isAdmin = !!roleData;

    // Check profile permissions
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("can_work_reports, can_view_all_reports")
      .eq("id", userId)
      .maybeSingle();

    if (!isAdmin && !profile?.can_work_reports) {
      return { reports: [], profiles: {}, canViewAll: false, isAdmin: false };
    }

    const canViewAll = isAdmin || !!(profile as any)?.can_view_all_reports;

    let query = supabaseAdmin
      .from("work_reports")
      .select("id, number, user_number, data, created_at, user_id, closed")
      .order("created_at", { ascending: false });

    if (!canViewAll) {
      query = query.eq("user_id", userId);
    }

    const { data: reports, error } = await query;
    if (error) throw error;

    // Load username lookup
    const { data: profiles } = await supabaseAdmin.from("profiles").select("id, username");
    const profileMap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p.username]));

    return {
      reports: reports ?? [],
      profiles: profileMap,
      canViewAll,
      isAdmin,
    };
  });

/**
 * Logs when a report is opened and sends push notification to admin(s).
 */
export const logReportOpen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const { data: r } = await supabaseAdmin
      .from("work_reports")
      .select("number, user_number, data, user_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!r) return { ok: false };

    const { data: openerProfile } = await supabaseAdmin
      .from("profiles")
      .select("username")
      .eq("id", userId)
      .maybeSingle();
    const username = openerProfile?.username || "Un trabajador";

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    const isOpenerAdmin = !!adminRole;

    const reportNum = r.user_number ?? r.number;
    const clientName = (r.data as any)?.cliente || "Sin cliente";

    // Try inserting into report_opens table if exists
    try {
      await supabaseAdmin.from("report_opens" as any).insert({
        report_id: data.id,
        user_id: userId,
      });
    } catch {
      // Table might not be migrated yet
    }

    // If opener is not an admin, notify all admins
    if (!isOpenerAdmin) {
      const { data: adminRoles } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");
      const adminIds = (adminRoles ?? []).map((a) => a.user_id).filter((id) => id !== userId);

      if (adminIds.length > 0) {
        const { data: toks } = await supabaseAdmin
          .from("push_tokens")
          .select("token")
          .in("user_id", adminIds);
        const tokens = (toks ?? []).map((t) => t.token);

        if (tokens.length > 0) {
          const { sendPush } = await import("./push.server");
          try {
            await sendPush(
              tokens,
              `Parte abierto: ${clientName}`,
              `${username} ha abierto el Parte Nº ${reportNum}`,
              `/parte/${data.id}`
            );
          } catch (e) {
            console.error("Error sending push for report opened:", e);
          }
        }
      }
    }

    return {
      ok: true,
      reportNum,
      clientName,
      username,
      userId,
    };
  });

/**
 * Admin: Toggles whether a user can view all work reports or only their own.
 */
export const setUserReportViewAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      enabled: z.boolean(),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Verify caller is admin
    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ can_view_all_reports: data.enabled } as any)
      .eq("id", data.id);

    if (error) throw error;
    return { ok: true };
  });

/**
 * Admin: Lista todos los partes para el panel de numeración.
 */
export const getAllReportsForNumberingServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const [{ data, error }, { data: profiles }] = await Promise.all([
      supabaseAdmin
        .from("work_reports")
        .select("id, number, user_number, created_at, user_id, data")
        .order("number", { ascending: false }),
      supabaseAdmin.from("profiles").select("id, username"),
    ]);

    if (error) throw error;

    const profileMap = Object.fromEntries(
      (profiles ?? []).map((p) => [p.id, p.username])
    );

    return {
      reports: (data ?? []).map((r) => {
        const creatorFromProfile = r.user_id ? profileMap[r.user_id] : null;
        const creatorFromData = String((r.data as any)?.tecnico ?? "").trim();
        const creator = creatorFromProfile || creatorFromData || "Sin autor";

        return {
          id: r.id as string,
          number: r.number as number,
          user_number: r.user_number as number | null,
          created_at: r.created_at as string,
          cliente: String((r.data as { cliente?: string })?.cliente ?? ""),
          creator,
        };
      }),
    };
  });

/**
 * Admin: Cambia el user_number de un parte — sin validación de duplicados.
 */
export const changeReportNumberServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), newNumber: z.number().int().positive() }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const { error } = await supabaseAdmin
      .from("work_reports")
      .update({ user_number: data.newNumber } as any)
      .eq("id", data.id);

    if (error) throw error;
    return { ok: true, conflict: false, conflictNum: 0, conflictCliente: "", conflictId: "" };
  });

export type ClientReportItem = {
  id: string;
  number: number;
  user_number: number | null;
  displayNumber: number;
  created_at: string;
  closed: boolean;
  tecnico: string;
};

export type ClientReportsSummary = {
  clientName: string;
  isRegisteredUser: boolean;
  totalPartes: number;
  lastParteNumber: number | null;
  lastParteDate: string | null;
  partes: ClientReportItem[];
};

/**
 * Admin: Obtiene el resumen consolidado de partes por cliente.
 * Para cada cliente devuelve:
 * - si tiene partes
 * - cuántos partes tiene hechos
 * - listado de los números de parte que tiene hechos
 * - por cuál número va (el último número de parte generado para él)
 */
export const getClientReportsSummaryAdminServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Verificar que el usuario sea admin
    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const [
      { data: profiles },
      { data: contacts },
      { data: equipmentRows },
      { data: reports },
      { data: userTypeRows },
      { data: adminRoles },
    ] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, username, can_work_reports").order("username"),
      supabaseAdmin.from("report_contacts").select("name").order("name"),
      supabaseAdmin.from("client_equipment").select("client_name"),
      supabaseAdmin
        .from("work_reports")
        .select("id, number, user_number, created_at, closed, data")
        .order("created_at", { ascending: false }),
      supabaseAdmin
        .from("client_equipment")
        .select("client_name, num_serie")
        .like("client_name", "__USER_TYPE__%"),
      supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin"),
    ]);

    const adminUserIds = new Set((adminRoles ?? []).map((a) => a.user_id));
    const userTypeMap = new Map<string, "worker" | "client">();
    for (const r of userTypeRows ?? []) {
      const uid = (r.client_name as string).replace("__USER_TYPE__", "");
      const val = String((r as any).num_serie || "").trim().toLowerCase();
      if (val === "worker" || val === "client") {
        userTypeMap.set(uid, val);
      }
    }

    // Identificar qué perfiles son trabajadores (no deben contarse ni listarse como clientes)
    const workerUserIds = new Set<string>();
    const workerUsernames = new Set<string>();
    for (const p of profiles ?? []) {
      const explicit = userTypeMap.get(p.id);
      const isAdmin = adminUserIds.has(p.id);
      const isWorker =
        explicit === "worker" || (!explicit && (isAdmin || !!(p as any).can_work_reports));
      if (isWorker) {
        workerUserIds.add(p.id);
        if (p.username) workerUsernames.add(p.username.trim().toLowerCase());
      }
    }

    // Nombres de usuario registrados que son estrictamente CLIENTES
    const registeredClientUsernames = new Set(
      (profiles ?? [])
        .filter((p) => !workerUserIds.has(p.id))
        .map((p) => (p.username || "").trim().toLowerCase())
        .filter(Boolean)
    );

    const clientMap = new Map<
      string,
      {
        displayName: string;
        isRegisteredUser: boolean;
        partes: ClientReportItem[];
      }
    >();

    // 1. Clientes registrados (SOLO los que son clientes, NUNCA trabajadores)
    for (const p of profiles ?? []) {
      if (workerUserIds.has(p.id)) continue;
      const name = (p.username || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!clientMap.has(key)) {
        clientMap.set(key, {
          displayName: name,
          isRegisteredUser: true,
          partes: [],
        });
      }
    }

    // 2. Contactos de partes
    for (const c of contacts ?? []) {
      const name = (c.name || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!clientMap.has(key)) {
        clientMap.set(key, {
          displayName: name,
          isRegisteredUser: registeredClientUsernames.has(key),
          partes: [],
        });
      }
    }

    // 3. Clientes con equipos
    for (const eq of equipmentRows ?? []) {
      const name = (eq.client_name || "").trim();
      if (!name || name.startsWith("__") || name.startsWith("AVERIA_")) continue;
      const key = name.toLowerCase();
      if (!clientMap.has(key)) {
        clientMap.set(key, {
          displayName: name,
          isRegisteredUser: registeredClientUsernames.has(key),
          partes: [],
        });
      }
    }

    // 4. Clientes en work_reports
    for (const r of reports ?? []) {
      const rawClient = String((r.data as any)?.cliente || "").trim();
      const clientName = rawClient || "Sin cliente asignado";
      const key = clientName.toLowerCase();

      if (!clientMap.has(key)) {
        clientMap.set(key, {
          displayName: clientName,
          isRegisteredUser: registeredClientUsernames.has(key),
          partes: [],
        });
      }

      const item: ClientReportItem = {
        id: r.id as string,
        number: r.number as number,
        user_number: r.user_number as number | null,
        displayNumber: (r.user_number ?? r.number) as number,
        created_at: r.created_at as string,
        closed: !!r.closed,
        tecnico: String((r.data as any)?.tecnico || "").trim(),
      };

      clientMap.get(key)!.partes.push(item);
    }

    // 5. Consolidar lista
    const clientsList: ClientReportsSummary[] = Array.from(clientMap.values()).map((entry) => {
      const sortedPartes = [...entry.partes].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      const latestParte = sortedPartes[0] || null;

      return {
        clientName: entry.displayName,
        isRegisteredUser: entry.isRegisteredUser,
        totalPartes: sortedPartes.length,
        lastParteNumber: latestParte ? latestParte.displayNumber : null,
        lastParteDate: latestParte ? latestParte.created_at : null,
        partes: sortedPartes,
      };
    });

    clientsList.sort((a, b) => {
      if (a.totalPartes > 0 && b.totalPartes === 0) return -1;
      if (a.totalPartes === 0 && b.totalPartes > 0) return 1;
      if (a.totalPartes > 0 && b.totalPartes > 0) {
        const timeA = a.lastParteDate ? new Date(a.lastParteDate).getTime() : 0;
        const timeB = b.lastParteDate ? new Date(b.lastParteDate).getTime() : 0;
        return timeB - timeA;
      }
      return a.clientName.localeCompare(b.clientName, "es-ES");
    });

    return {
      clients: clientsList,
      totalClients: clientsList.length,
      clientsWithReports: clientsList.filter((c) => c.totalPartes > 0).length,
      totalReports: (reports ?? []).length,
    };
  });

/**
 * Admin: Obtiene la configuración de numeración de partes por trabajador.
 * Se almacena en client_equipment con un prefijo especial __REPORT_CONFIG__.
 */
export const getWorkerReportConfigServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const { data: rows } = await supabaseAdmin
      .from("client_equipment")
      .select("*")
      .like("client_name", "__REPORT_CONFIG__%");

    const configs = (rows ?? []).map((r) => {
      const userId = (r.client_name as string).replace("__REPORT_CONFIG__", "");
      const meta = r as any;
      return {
        userId,
        nextNumber: parseInt(String(meta.num_serie || "1"), 10) || 1,
        yearPrefix: parseInt(String(meta.modelo || String(new Date().getFullYear())), 10) || new Date().getFullYear(),
      };
    });

    return { configs };
  });

/**
 * Admin: Configura la numeración de partes para un trabajador.
 */
export const setWorkerReportConfigServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      userId: z.string().uuid(),
      nextNumber: z.number().int().min(0),
      yearPrefix: z.number().int().min(2000).max(2099),
    }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const configName = `__REPORT_CONFIG__${data.userId}`;

    // Check if config row exists
    const { data: existing } = await supabaseAdmin
      .from("client_equipment")
      .select("id")
      .eq("client_name", configName)
      .maybeSingle();

    if (existing) {
      // Update
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .update({
          num_serie: String(data.nextNumber),
          modelo: String(data.yearPrefix),
        } as any)
        .eq("id", existing.id);
      if (error) throw error;
    } else {
      // Insert
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .insert({
          client_name: configName,
          tipo_maquina: "report_config",
          num_serie: String(data.nextNumber),
          modelo: String(data.yearPrefix),
        } as any);
      if (error) throw error;
    }

    return { ok: true };
  });

/**
 * Server function: Get the next report number for a worker and increment the counter.
 * Called when creating a new report.
 */
export const getNextReportNumberServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;
    const configName = `__REPORT_CONFIG__${userId}`;

    // Get current config
    const { data: existing } = await supabaseAdmin
      .from("client_equipment")
      .select("id, num_serie, modelo")
      .eq("client_name", configName)
      .maybeSingle();

    const currentYear = new Date().getFullYear();
    let nextNumber: number;
    let yearPrefix: number;

    if (existing) {
      nextNumber = parseInt(String((existing as any).num_serie || "1"), 10) || 1;
      yearPrefix = parseInt(String((existing as any).modelo || String(currentYear)), 10) || currentYear;

      // Increment counter
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .update({
          num_serie: String(nextNumber + 1),
        } as any)
        .eq("id", existing.id);
      if (error) {
        console.error("Error incrementing report counter:", error);
      }
    } else {
      // No config exists, create one starting at 1
      nextNumber = 1;
      yearPrefix = currentYear;

      const { error } = await supabaseAdmin
        .from("client_equipment")
        .insert({
          client_name: configName,
          tipo_maquina: "report_config",
          num_serie: "2", // Next will be 2
          modelo: String(currentYear),
        } as any);
      if (error) {
        console.error("Error creating report config:", error);
      }
    }

    return { nextNumber, yearPrefix };
  });

function parseTimeToMinutes(t?: string): number | null {
  if (!t) return null;
  const parts = t.trim().split(":");
  const [hours, minutes] = parts;
  if (hours === undefined || minutes === undefined) return null;
  const h = parseInt(hours, 10);
  const m = parseInt(minutes, 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

export type ClientViewWorkReport = {
  id: string;
  number: number;
  user_number: number | null;
  displayNumber: number;
  created_at: string;
  cliente: string;
  tecnico: string;
  direccion: string;
  data: any;
  totalHoursFormatted: string;
  totalHours: number;
  hasSignature: boolean;
  signerName: string;
  signatureImage: string | null;
  trabajosList: Array<{ descripcion: string; cantidad: string; codigo?: string }>;
  fotosCount: number;
  closed: boolean;
};

/**
 * Consulta los partes de trabajo correspondientes a la empresa del cliente autenticado.
 * - Solo devuelve los partes que correspondan a su empresa.
 * - Incluye fecha, horas, trabajos realizados, firma y metadatos para descargar el PDF oficial en cualquier momento.
 */
export const getMyClientReportsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ clientFilter: z.string().optional() }).optional().parse(d)
  )
  .handler(async ({ data: input, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const [{ data: roleData }, { data: profile }] = await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .eq("role", "admin")
        .maybeSingle(),
      supabaseAdmin
        .from("profiles")
        .select("id, username")
        .eq("id", userId)
        .maybeSingle(),
    ]);

    const isAdmin = !!roleData;
    const clientUsername = (profile?.username || "").trim();

    let targetClientNames: string[] = [];

    if (isAdmin && input?.clientFilter) {
      targetClientNames = [input.clientFilter.trim().toLowerCase()];
    } else if (!isAdmin) {
      if (!clientUsername) {
        return {
          companyName: "Sin empresa asignada",
          reports: [] as ClientViewWorkReport[],
          totalReports: 0,
          totalHoursFormatted: "0 h",
        };
      }
      targetClientNames = [clientUsername.toLowerCase()];

      // Buscar si tiene máquinas asociadas en client_equipment
      const { data: eq } = await supabaseAdmin
        .from("client_equipment")
        .select("client_name");
      for (const item of eq ?? []) {
        const cn = (item.client_name || "").trim().toLowerCase();
        if (
          cn &&
          (cn.includes(clientUsername.toLowerCase()) || clientUsername.toLowerCase().includes(cn))
        ) {
          if (!targetClientNames.includes(cn)) {
            targetClientNames.push(cn);
          }
        }
      }
    }

    // Consultar todos los partes
    const { data: allReports, error } = await supabaseAdmin
      .from("work_reports")
      .select("id, number, user_number, created_at, closed, data")
      .order("created_at", { ascending: false });

    if (error) throw error;

    // Filtrar los partes que pertenecen a la empresa del cliente
    const matched = (allReports ?? []).filter((r) => {
      if (isAdmin && !input?.clientFilter) return true;
      const repClient = String((r.data as any)?.cliente || "").trim().toLowerCase();
      if (!repClient) return false;
      return targetClientNames.some(
        (target) => repClient === target || repClient.includes(target) || target.includes(repClient)
      );
    });

    let cumulativeMinutes = 0;

    const reports: ClientViewWorkReport[] = matched.map((r) => {
      const d = r.data as any;
      const displayNumber = (r.user_number ?? r.number) as number;

      let totalMin = 0;
      if (Array.isArray(d?.dias)) {
        for (const dia of d.dias) {
          const mDe = parseTimeToMinutes(dia.mananaDe);
          const mA = parseTimeToMinutes(dia.mananaA);
          if (mDe !== null && mA !== null && mA > mDe) totalMin += mA - mDe;

          const tDe = parseTimeToMinutes(dia.tardeDe);
          const tA = parseTimeToMinutes(dia.tardeA);
          if (tDe !== null && tA !== null && tA > tDe) totalMin += tA - tDe;
        }
      }
      cumulativeMinutes += totalMin;

      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      const totalHoursFormatted = m > 0 ? `${h}h ${m}m` : `${h} h`;

      const trabajosList = Array.isArray(d?.trabajos)
        ? d.trabajos
            .filter((t: any) => t?.descripcion?.trim())
            .map((t: any) => ({
              descripcion: String(t.descripcion || "").trim(),
              cantidad: String(t.cantidad || "1").trim(),
              codigo: String(t.codigo || "").trim(),
            }))
        : [];

      return {
        id: r.id as string,
        number: r.number as number,
        user_number: r.user_number as number | null,
        displayNumber,
        created_at: r.created_at as string,
        cliente: String(d?.cliente || clientUsername || "Cliente"),
        tecnico: String(d?.tecnico || "").trim() || "Técnico Gruper",
        direccion: String(d?.direccion || "").trim(),
        data: d,
        totalHours: totalMin / 60,
        totalHoursFormatted,
        hasSignature: !!d?.firma,
        signerName: String(d?.firmaNombre || "").trim(),
        signatureImage: d?.firma || null,
        trabajosList,
        fotosCount: Array.isArray(d?.fotos) ? d.fotos.length : 0,
        closed: !!r.closed,
      };
    });

    const cumH = Math.floor(cumulativeMinutes / 60);
    const cumM = cumulativeMinutes % 60;
    const totalHoursFormatted = cumM > 0 ? `${cumH}h ${cumM}m` : `${cumH} h`;

    return {
      companyName: clientUsername || "Tu Empresa",
      reports,
      totalReports: reports.length,
      totalHoursFormatted,
    };
  });

/**
 * Lee los perfiles de trabajadores y sus iniciales desde el servidor (sin bloqueos de RLS).
 */
export const getWorkerInitialsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [
      { data: profiles, error },
      { data: initialsRows },
      { data: userTypeRows },
      { data: roles },
    ] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, username, can_work_reports").order("username"),
      supabaseAdmin
        .from("client_equipment")
        .select("client_name, num_serie")
        .like("client_name", "__INITIALS__%"),
      supabaseAdmin
        .from("client_equipment")
        .select("client_name, num_serie")
        .like("client_name", "__USER_TYPE__%"),
      supabaseAdmin.from("user_roles").select("user_id, role"),
    ]);

    if (error) throw error;

    const dbInitialsMap: Record<string, string> = {};
    for (const row of initialsRows ?? []) {
      const userId = String((row as any).client_name || "").replace("__INITIALS__", "");
      const val = String((row as any).num_serie || "").trim().toUpperCase();
      if (userId && val) dbInitialsMap[userId] = val;
    }

    const adminSet = new Set((roles ?? []).filter((r) => r.role === "admin").map((r) => r.user_id));
    const userTypeMap: Record<string, string> = {};
    for (const row of userTypeRows ?? []) {
      const userId = String((row as any).client_name || "").replace("__USER_TYPE__", "");
      const val = String((row as any).num_serie || "").trim().toLowerCase();
      if (userId && val) userTypeMap[userId] = val;
    }

    const list: Array<{ id: string; username: string; initials: string }> = [];
    const map: Record<string, string> = {};

    for (const p of profiles ?? []) {
      const item = p as any;
      const finalInit = dbInitialsMap[item.id] || item.username.slice(0, 2).toUpperCase();
      map[item.id] = finalInit;

      const explicit = userTypeMap[item.id];
      const isAdmin = adminSet.has(item.id);
      const isWorker =
        explicit === "worker" || (!explicit && (isAdmin || !!item.can_work_reports));

      if (isWorker) {
        list.push({ id: item.id, username: item.username, initials: finalInit });
      }
    }

    return { list, map };
  });

/**
 * Admin: Guarda las iniciales de un trabajador en client_equipment.
 */
export const saveWorkerInitialsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ userId: z.string().uuid(), initials: z.string().max(5) }).parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const key = `__INITIALS__${data.userId}`;
    const clean = data.initials.trim().toUpperCase();

    const { data: existingRows, error: fetchErr } = await supabaseAdmin
      .from("client_equipment")
      .select("id")
      .eq("client_name", key);
    if (fetchErr) throw fetchErr;

    const [first, ...rest] = existingRows ?? [];
    if (first) {
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .update({ num_serie: clean } as any)
        .eq("id", first!.id);
      if (error) throw error;

      // Clean up any accidental duplicate rows for this key
      if (rest.length > 0) {
        await supabaseAdmin
          .from("client_equipment")
          .delete()
          .in("id", rest.map((r) => r.id));
      }
    } else {
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .insert({ client_name: key, tipo_maquina: "worker_initials", num_serie: clean } as any);
      if (error) throw error;
    }

    return { ok: true, initials: clean };
  });

/**
 * Devuelve el historial de partes firmados de una máquina concreta a lo largo del año.
 * Solo accesible para administradores o clientes con el permiso __PERM_MACHINE_HISTORY__ activado.
 */
export const getMachineSignedHistoryServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        machineId: z.string().uuid(),
        year: z.number().int().min(2000).max(2100).optional(),
        includeAllClient: z.boolean().optional(),
      })
      .parse(d)
  )
  .handler(async ({ data: input, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;
    const targetYear = input.year ?? new Date().getFullYear();

    const [{ data: roleData }, { data: permRow }, { data: profile }, { data: machine }] =
      await Promise.all([
        supabaseAdmin
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("role", "admin")
          .maybeSingle(),
        supabaseAdmin
          .from("client_equipment")
          .select("num_serie")
          .eq("client_name", `__PERM_MACHINE_HISTORY__${userId}`)
          .maybeSingle(),
        supabaseAdmin.from("profiles").select("id, username").eq("id", userId).maybeSingle(),
        supabaseAdmin.from("machines").select("id, name, description").eq("id", input.machineId).maybeSingle(),
      ]);

    const isAdmin = !!roleData;
    const hasPerm = isAdmin || String((permRow as any)?.num_serie || "") === "true";

    if (!hasPerm || !machine) {
      return {
        authorized: hasPerm,
        machineName: machine?.name || "",
        reports: [] as Array<ClientViewWorkReport & { user_id: string }>,
        availableYears: [targetYear],
        totalHoursFormatted: "0 h",
      };
    }

    if (!isAdmin) {
      const { data: accessRow } = await supabaseAdmin
        .from("machine_access")
        .select("machine_id")
        .eq("user_id", userId)
        .eq("machine_id", input.machineId)
        .maybeSingle();
      if (!accessRow) {
        return {
          authorized: false,
          machineName: machine.name,
          reports: [] as Array<ClientViewWorkReport & { user_id: string }>,
          availableYears: [targetYear],
          totalHoursFormatted: "0 h",
        };
      }
    }

    const clientUsername = (profile?.username || "").trim();
    const targetClientNames: string[] = [];
    if (!isAdmin && clientUsername) {
      targetClientNames.push(clientUsername.toLowerCase());
      const { data: eq } = await supabaseAdmin.from("client_equipment").select("client_name");
      for (const item of eq ?? []) {
        const cn = (item.client_name || "").trim().toLowerCase();
        if (
          cn &&
          !cn.startsWith("__") &&
          !cn.startsWith("averia_") &&
          (cn.includes(clientUsername.toLowerCase()) || clientUsername.toLowerCase().includes(cn))
        ) {
          if (!targetClientNames.includes(cn)) targetClientNames.push(cn);
        }
      }
    }

    const { data: allReports, error } = await supabaseAdmin
      .from("work_reports")
      .select("id, user_id, number, user_number, created_at, closed, data")
      .order("created_at", { ascending: false });

    if (error) throw error;

    const machineNameNorm = (machine.name || "").trim().toLowerCase();
    const machineDescNorm = (machine.description || "").trim().toLowerCase();
    const machineTokens = `${machineNameNorm} ${machineDescNorm}`
      .split(/[\s\-_·,/()]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);

    const matchesMachine = (d: any): boolean => {
      if (input.includeAllClient) return true;
      const candidates: string[] = [];
      if (d?.codigoMaquina) candidates.push(String(d.codigoMaquina).trim().toLowerCase());
      if (d?.numSerie) candidates.push(String(d.numSerie).trim().toLowerCase());
      if (Array.isArray(d?.maquinas)) {
        for (const m of d.maquinas) {
          if (m?.codigoMaquina) candidates.push(String(m.codigoMaquina).trim().toLowerCase());
          if (m?.numSerie) candidates.push(String(m.numSerie).trim().toLowerCase());
        }
      }
      const cleanCandidates = candidates.filter(Boolean);
      if (cleanCandidates.length === 0) return false;

      return cleanCandidates.some((cand) => {
        if (machineNameNorm && (cand.includes(machineNameNorm) || machineNameNorm.includes(cand))) {
          return true;
        }
        if (machineDescNorm && (cand.includes(machineDescNorm) || machineDescNorm.includes(cand))) {
          return true;
        }
        return machineTokens.some((tok) => cand.includes(tok));
      });
    };

    // Filtrar partes firmados pertenecientes al cliente y a la máquina
    const signedForMachine = (allReports ?? []).filter((r) => {
      const d = r.data as any;
      if (!d?.firma) return false;
      if (!isAdmin) {
        const repClient = String(d?.cliente || "").trim().toLowerCase();
        if (!repClient) return false;
        const belongsToClient = targetClientNames.some(
          (target) => repClient === target || repClient.includes(target) || target.includes(repClient)
        );
        if (!belongsToClient) return false;
      }
      return matchesMachine(d);
    });

    const yearsSet = new Set<number>([new Date().getFullYear()]);
    for (const r of signedForMachine) {
      const y = new Date(r.created_at).getFullYear();
      if (!isNaN(y)) yearsSet.add(y);
    }
    const availableYears = Array.from(yearsSet).sort((a, b) => b - a);

    const yearMatched = signedForMachine.filter(
      (r) => new Date(r.created_at).getFullYear() === targetYear
    );

    let cumulativeMinutes = 0;
    const reports: Array<ClientViewWorkReport & { user_id: string }> = yearMatched.map((r) => {
      const d = r.data as any;
      const displayNumber = (r.user_number ?? r.number) as number;

      let totalMin = 0;
      if (Array.isArray(d?.dias)) {
        for (const dia of d.dias) {
          if (dia.idaA && dia.vueltaDe) {
            const s = parseTimeToMinutes(dia.idaA);
            const e = parseTimeToMinutes(dia.vueltaDe);
            if (s !== null && e !== null && e > s) {
              totalMin += e - s;
              continue;
            }
          }
          const mDe = parseTimeToMinutes(dia.mananaDe);
          const mA = parseTimeToMinutes(dia.mananaA);
          if (mDe !== null && mA !== null && mA > mDe) totalMin += mA - mDe;

          const tDe = parseTimeToMinutes(dia.tardeDe);
          const tA = parseTimeToMinutes(dia.tardeA);
          if (tDe !== null && tA !== null && tA > tDe) totalMin += tA - tDe;
        }
      }
      cumulativeMinutes += totalMin;

      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      const totalHoursFormatted = m > 0 ? `${h}h ${m}m` : `${h} h`;

      const trabajosList = Array.isArray(d?.trabajos)
        ? d.trabajos
            .filter((t: any) => t?.descripcion?.trim())
            .map((t: any) => ({
              descripcion: String(t.descripcion || "").trim(),
              cantidad: String(t.cantidad || "1").trim(),
              codigo: String(t.codigo || "").trim(),
            }))
        : [];

      const fotosCount = Array.isArray(d?.fotos) ? d.fotos.length : 0;

      return {
        id: r.id as string,
        user_id: r.user_id as string,
        number: r.number as number,
        user_number: r.user_number as number | null,
        displayNumber,
        created_at: r.created_at as string,
        cliente: String(d?.cliente || clientUsername || "Cliente"),
        tecnico: String(d?.tecnico || "").trim() || "Técnico Gruper",
        direccion: String(d?.direccion || "").trim(),
        data: d,
        totalHours: totalMin / 60,
        totalHoursFormatted,
        hasSignature: true,
        signerName: String(d?.firmaNombre || "").trim(),
        signatureImage: d?.firma || null,
        trabajosList,
        fotosCount,
        closed: !!r.closed,
      };
    });

    const totalH = Math.floor(cumulativeMinutes / 60);
    const totalM = cumulativeMinutes % 60;
    const totalHoursFormatted = totalM > 0 ? `${totalH}h ${totalM}m` : `${totalH} h`;

    return {
      authorized: true,
      machineName: machine.name,
      reports,
      availableYears,
      totalHoursFormatted,
    };
  });

export type ReminderTimeUnit = "seconds" | "minutes" | "hours";

export type ReportReminderRule = {
  enabled: boolean;
  value: number;
  unit: ReminderTimeUnit;
};

export type ReportRemindersConfig = {
  rules: [ReportReminderRule, ReportReminderRule, ReportReminderRule, ReportReminderRule];
  applyToAll: boolean;
  enabledUserIds: string[];
};

const DEFAULT_REMINDERS_CONFIG: ReportRemindersConfig = {
  rules: [
    { enabled: true, value: 5, unit: "minutes" },
    { enabled: true, value: 24, unit: "hours" },
    { enabled: false, value: 1, unit: "hours" },
    { enabled: false, value: 48, unit: "hours" },
  ],
  applyToAll: true,
  enabledUserIds: [],
};

const REMINDERS_CONFIG_KEY = "__REPORT_REMINDERS_CONFIG__";

function parseRemindersConfig(raw?: string | null): ReportRemindersConfig {
  if (!raw) return DEFAULT_REMINDERS_CONFIG;
  try {
    const parsed = JSON.parse(raw);
    const rawRules = Array.isArray(parsed?.rules) ? parsed.rules : [];
    const rules = [0, 1, 2, 3].map((idx) => {
      const r = rawRules[idx] || DEFAULT_REMINDERS_CONFIG.rules[idx]!;
      const unit: ReminderTimeUnit =
        r?.unit === "seconds" || r?.unit === "minutes" || r?.unit === "hours"
          ? r.unit
          : DEFAULT_REMINDERS_CONFIG.rules[idx]!.unit;
      const valNum = Number(r?.value);
      return {
        enabled: typeof r?.enabled === "boolean" ? r.enabled : DEFAULT_REMINDERS_CONFIG.rules[idx]!.enabled,
        value: Number.isFinite(valNum) && valNum > 0 ? valNum : DEFAULT_REMINDERS_CONFIG.rules[idx]!.value,
        unit,
      };
    }) as [ReportReminderRule, ReportReminderRule, ReportReminderRule, ReportReminderRule];

    return {
      rules,
      applyToAll: typeof parsed?.applyToAll === "boolean" ? parsed.applyToAll : true,
      enabledUserIds: Array.isArray(parsed?.enabledUserIds)
        ? parsed.enabledUserIds.filter((id: unknown) => typeof id === "string")
        : [],
    };
  } catch {
    return DEFAULT_REMINDERS_CONFIG;
  }
}

/**
 * Lee la configuración de los 4 avisos de partes pendientes (accesible para todos los usuarios autenticados).
 */
export const getReportRemindersConfigServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", REMINDERS_CONFIG_KEY)
      .limit(1)
      .maybeSingle();

    return parseRemindersConfig((row as any)?.num_serie);
  });

/**
 * Admin: Guarda la configuración de los 4 avisos y los usuarios seleccionados.
 */
export const saveReportRemindersConfigServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        rules: z
          .array(
            z.object({
              enabled: z.boolean(),
              value: z.number().min(1).max(100000),
              unit: z.enum(["seconds", "minutes", "hours"]),
            })
          )
          .length(4),
        applyToAll: z.boolean(),
        enabledUserIds: z.array(z.string().uuid()),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const payload = JSON.stringify(data);
    const { data: existingRows, error: fetchErr } = await supabaseAdmin
      .from("client_equipment")
      .select("id")
      .eq("client_name", REMINDERS_CONFIG_KEY);
    if (fetchErr) throw fetchErr;

    if (existingRows && existingRows.length > 0) {
      const [first, ...rest] = existingRows;
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .update({ num_serie: payload } as any)
        .eq("id", first!.id);
      if (error) throw error;
      if (rest.length > 0) {
        await supabaseAdmin
          .from("client_equipment")
          .delete()
          .in("id", rest.map((r) => r.id));
      }
    } else {
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .insert({
          client_name: REMINDERS_CONFIG_KEY,
          tipo_maquina: "report_reminders",
          num_serie: payload,
        } as any);
      if (error) throw error;
    }

    return { ok: true };
  });

/**
 * Devuelve los partes del usuario actual que siguen sin firmar o sin cerrar.
 */
export const getMyPendingUnsignedReportsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("work_reports")
      .select("id, number, user_number, created_at, closed, data")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) throw error;

    return (rows ?? [])
      .filter((r) => {
        const d = (r.data as any) || {};
        return !r.closed || !d.firma;
      })
      .map((r) => {
        const d = (r.data as any) || {};
        return {
          id: r.id as string,
          number: r.number as number,
          user_number: r.user_number as number | null,
          created_at: r.created_at as string,
          closed: !!r.closed,
          hasSignature: !!d.firma,
          cliente: String(d.cliente || "").trim() || "Sin cliente",
          tipo: (d.tipo === "taller" ? "taller" : "trabajo") as "trabajo" | "taller",
        };
      });
  });

/**
 * Ejecuta en el servidor el envío de notificaciones push FCM de partes pendientes
 * (avisa incluso a usuarios con la aplicación cerrada del todo).
 */
export const checkPendingRemindersPushServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { dispatchDueReportRemindersPush } = await import("./report-reminders.server");
    return await dispatchDueReportRemindersPush();
  });

const SMART_KEYWORDS_CONFIG_KEY = "__SMART_KEYWORDS_CONFIG__";

/**
 * Lee la configuración de detección inteligente de palabras clave.
 */
export const getSmartKeywordsConfigServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { parseSmartKeywordsConfig } = await import("./smart-keywords");
    const { data: row } = await supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", SMART_KEYWORDS_CONFIG_KEY)
      .limit(1)
      .maybeSingle();

    return parseSmartKeywordsConfig((row as any)?.num_serie);
  });

/**
 * Admin: Guarda la configuración de palabras clave y los usuarios activos.
 */
export const saveSmartKeywordsConfigServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        rules: z.array(
          z.object({
            id: z.string().min(1),
            enabled: z.boolean(),
            keywords: z.array(z.string()),
            title: z.string(),
            fields: z.array(
              z.enum([
                "serial_new",
                "serial_old",
                "work_hours",
                "ownership",
                "notes",
                "presion_entrada_venturi",
                "presion_salida_venturi",
                "aspiracion",
                "pureza",
                "litros_minuto",
              ])
            ),
          })
        ),
        applyToAll: z.boolean(),
        enabledUserIds: z.array(z.string().uuid()),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const payload = JSON.stringify(data);
    const { data: existingRows, error: fetchErr } = await supabaseAdmin
      .from("client_equipment")
      .select("id")
      .eq("client_name", SMART_KEYWORDS_CONFIG_KEY);
    if (fetchErr) throw fetchErr;

    if (existingRows && existingRows.length > 0) {
      const [first, ...rest] = existingRows;
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .update({ num_serie: payload } as any)
        .eq("id", first!.id);
      if (error) throw error;
      if (rest.length > 0) {
        await supabaseAdmin
          .from("client_equipment")
          .delete()
          .in("id", rest.map((r) => r.id));
      }
    } else {
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .insert({
          client_name: SMART_KEYWORDS_CONFIG_KEY,
          tipo_maquina: "smart_keywords",
          num_serie: payload,
        } as any);
      if (error) throw error;
    }

    return { ok: true };
  });

const CLIENT_COMPONENTS_CONFIG_KEY = "__CLIENT_COMPONENTS_CONFIG__";
const CLIENT_COMP_FOLDER_PREFIX = "__CLIENT_COMP_FOLDER__";

/**
 * Lee la configuración global de componentes por cliente (Concentradores, Bombas, Ozono, Venturi, etc.).
 */
export const getClientComponentsConfigServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { parseClientComponentsConfig } = await import("./client-components");
    const { data: row } = await supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", CLIENT_COMPONENTS_CONFIG_KEY)
      .limit(1)
      .maybeSingle();

    return parseClientComponentsConfig((row as any)?.num_serie);
  });

/**
 * Admin: Guarda la configuración de tipos de componentes y activación por cliente.
 */
export const saveClientComponentsConfigServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        types: z.array(
          z.object({
            id: z.string().min(1),
            name: z.string(),
            keywords: z.array(z.string()),
            fields: z.array(z.string()),
            autoSave: z.boolean(),
            enabled: z.boolean(),
          })
        ),
        customVariables: z.array(
          z.object({
            id: z.string().min(1),
            label: z.string().min(1),
            unit: z.string().optional(),
            builtIn: z.boolean().optional(),
          })
        ),
        applyToAllClients: z.boolean(),
        enabledClients: z.array(z.string()),
        disabledClients: z.array(z.string()),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const payload = JSON.stringify(data);
    const { data: existingRows, error: fetchErr } = await supabaseAdmin
      .from("client_equipment")
      .select("id")
      .eq("client_name", CLIENT_COMPONENTS_CONFIG_KEY);
    if (fetchErr) throw fetchErr;

    if (existingRows && existingRows.length > 0) {
      const [first, ...rest] = existingRows;
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .update({ num_serie: payload } as any)
        .eq("id", first!.id);
      if (error) throw error;
      if (rest.length > 0) {
        await supabaseAdmin
          .from("client_equipment")
          .delete()
          .in("id", rest.map((r) => r.id));
      }
    } else {
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .insert({
          client_name: CLIENT_COMPONENTS_CONFIG_KEY,
          tipo_maquina: "client_components_config",
          num_serie: payload,
        } as any);
      if (error) throw error;
    }
    return { ok: true };
  });

/**
 * Lee los componentes guardados en la carpeta de un cliente concreto.
 */
export const getClientComponentsFolderServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ clientName: z.string() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const {
      normalizeClientKey,
      parseClientComponentsConfig,
      isClientComponentsEnabledForClient,
    } = await import("./client-components");
    type SavedItem = import("./client-components").ClientSavedComponent;

    const key = normalizeClientKey(data.clientName);
    if (!key) return { enabled: false, items: [] as SavedItem[] };

    const [{ data: cfgRow }, { data: folderRow }] = await Promise.all([
      supabaseAdmin
        .from("client_equipment")
        .select("num_serie")
        .eq("client_name", CLIENT_COMPONENTS_CONFIG_KEY)
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("client_equipment")
        .select("num_serie")
        .eq("client_name", `${CLIENT_COMP_FOLDER_PREFIX}${key}`)
        .limit(1)
        .maybeSingle(),
    ]);

    const config = parseClientComponentsConfig((cfgRow as any)?.num_serie);
    const enabled = isClientComponentsEnabledForClient(config, key);

    let items: SavedItem[] = [];
    try {
      const parsed = JSON.parse((folderRow as any)?.num_serie || "[]");
      if (Array.isArray(parsed)) items = parsed;
    } catch {}

    return { enabled, items };
  });

/**
 * Admin: Guarda manualmente la carpeta de componentes de un cliente (añadir / borrar).
 */
export const saveClientComponentsFolderServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        clientName: z.string().min(1),
        items: z.array(
          z.object({
            id: z.string(),
            componentTypeId: z.string(),
            componentName: z.string(),
            serialNumber: z.string(),
            workHours: z.string().optional(),
            ownership: z.string().optional(),
            variables: z.record(z.string()).optional(),
            lastAction: z.string().optional(),
            lastReportId: z.string().optional(),
            updatedAt: z.string(),
            history: z
              .array(
                z.object({
                  date: z.string(),
                  workHours: z.string().optional(),
                  ownership: z.string().optional(),
                  variables: z.record(z.string()).optional(),
                  action: z.string().optional(),
                  reportId: z.string().optional(),
                })
              )
              .optional(),
          })
        ),
      })
      .parse(d)
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { normalizeClientKey } = await import("./client-components");

    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) throw new Error("No autorizado");

    const folderKey = `${CLIENT_COMP_FOLDER_PREFIX}${normalizeClientKey(data.clientName)}`;
    const payload = JSON.stringify(data.items);

    const { data: existingRows } = await supabaseAdmin
      .from("client_equipment")
      .select("id")
      .eq("client_name", folderKey);

    if (existingRows && existingRows.length > 0) {
      const [first, ...rest] = existingRows;
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .update({ num_serie: payload } as any)
        .eq("id", first!.id);
      if (error) throw error;
      if (rest.length > 0) {
        await supabaseAdmin
          .from("client_equipment")
          .delete()
          .in("id", rest.map((r) => r.id));
      }
    } else {
      const { error } = await supabaseAdmin
        .from("client_equipment")
        .insert({
          client_name: folderKey,
          tipo_maquina: "client_components_folder",
          num_serie: payload,
        } as any);
      if (error) throw error;
    }

    return { ok: true };
  });

/**
 * Autoguarda en la carpeta del cliente los componentes detectados en las líneas de trabajo de un parte.
 */
export const syncReportClientComponentsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        clientName: z.string(),
        reportId: z.string().optional(),
        trabajos: z.array(z.object({ descripcion: z.string() })),
      })
      .parse(d)
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const {
      normalizeClientKey,
      parseClientComponentsConfig,
      isClientComponentsEnabledForClient,
      matchComponentTypeForText,
      extractComponentDetailsFromLine,
      getAllComponentVariables,
    } = await import("./client-components");
    type SavedItem = import("./client-components").ClientSavedComponent;

    const clientKey = normalizeClientKey(data.clientName);
    if (!clientKey) return { saved: 0 };

    const folderKey = `${CLIENT_COMP_FOLDER_PREFIX}${clientKey}`;
    const [{ data: cfgRow }, { data: folderRows }] = await Promise.all([
      supabaseAdmin
        .from("client_equipment")
        .select("num_serie")
        .eq("client_name", CLIENT_COMPONENTS_CONFIG_KEY)
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("client_equipment")
        .select("id, num_serie")
        .eq("client_name", folderKey),
    ]);

    const config = parseClientComponentsConfig((cfgRow as any)?.num_serie);
    if (!isClientComponentsEnabledForClient(config, clientKey)) {
      return { saved: 0 };
    }

    const autoSaveTypes = config.types.filter((t) => t.enabled && t.autoSave);
    if (autoSaveTypes.length === 0) return { saved: 0 };

    let items: SavedItem[] = [];
    const firstRow = folderRows?.[0];
    if (firstRow) {
      try {
        const parsed = JSON.parse((firstRow as any).num_serie || "[]");
        if (Array.isArray(parsed)) items = parsed;
      } catch {}
    }

    let changes = 0;
    const nowIso = new Date().toISOString();
    const allVars = getAllComponentVariables(config.customVariables);

    for (const line of data.trabajos) {
      const matchedType = matchComponentTypeForText(line.descripcion, autoSaveTypes);
      if (!matchedType) continue;
      const extracted = extractComponentDetailsFromLine(
        line.descripcion,
        matchedType,
        allVars,
        data.reportId
      );
      if (!extracted) continue;

      const normSerial = extracted.serialNumber.trim().toLowerCase();
      const existingIdx = items.findIndex(
        (x) =>
          x.componentTypeId === extracted.componentTypeId &&
          x.serialNumber.trim().toLowerCase() === normSerial
      );

      if (existingIdx >= 0) {
        const previous = items[existingIdx]!;
        const workHours = extracted.workHours || previous.workHours;
        const ownership = extracted.ownership || previous.ownership;
        const lastReportId = extracted.lastReportId || previous.lastReportId;

        const prevHistory =
          Array.isArray(previous.history) && previous.history.length > 0
            ? [...previous.history]
            : [
                {
                  date: previous.updatedAt,
                  ...(previous.workHours ? { workHours: previous.workHours } : {}),
                  ...(previous.ownership ? { ownership: previous.ownership } : {}),
                  ...(previous.variables ? { variables: previous.variables } : {}),
                  ...(previous.lastAction ? { action: previous.lastAction } : {}),
                  ...(previous.lastReportId ? { reportId: previous.lastReportId } : {}),
                },
              ];

        const nextReading = {
          date: nowIso,
          ...(extracted.workHours ? { workHours: extracted.workHours } : {}),
          ...(extracted.ownership ? { ownership: extracted.ownership } : {}),
          ...(extracted.variables ? { variables: extracted.variables } : {}),
          ...(extracted.lastAction ? { action: extracted.lastAction } : {}),
          ...(extracted.lastReportId ? { reportId: extracted.lastReportId } : {}),
        };

        const lastEntry = prevHistory[prevHistory.length - 1];
        const sameReport =
          Boolean(extracted.lastReportId) && lastEntry?.reportId === extracted.lastReportId;
        const sameValues =
          (lastEntry?.workHours ?? "") === (extracted.workHours ?? "") &&
          JSON.stringify(lastEntry?.variables ?? {}) === JSON.stringify(extracted.variables ?? {});

        if (sameReport) {
          prevHistory[prevHistory.length - 1] = { ...lastEntry, ...nextReading };
        } else if (!sameValues) {
          prevHistory.push(nextReading);
        }

        items[existingIdx] = {
          ...previous,
          componentName: extracted.componentName,
          ...(workHours ? { workHours } : {}),
          ...(ownership ? { ownership } : {}),
          variables: {
            ...(previous.variables ?? {}),
            ...(extracted.variables ?? {}),
          },
          ...(extracted.lastAction ? { lastAction: extracted.lastAction } : {}),
          ...(lastReportId ? { lastReportId } : {}),
          updatedAt: nowIso,
          history: prevHistory,
        };
      } else {
        items.unshift({
          id: `cc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ...extracted,
          updatedAt: nowIso,
          history: [
            {
              date: nowIso,
              ...(extracted.workHours ? { workHours: extracted.workHours } : {}),
              ...(extracted.ownership ? { ownership: extracted.ownership } : {}),
              ...(extracted.variables ? { variables: extracted.variables } : {}),
              ...(extracted.lastAction ? { action: extracted.lastAction } : {}),
              ...(extracted.lastReportId ? { reportId: extracted.lastReportId } : {}),
            },
          ],
        });
      }
      changes += 1;
    }

    if (changes === 0) return { saved: 0 };

    const payload = JSON.stringify(items);
    if (firstRow) {
      await supabaseAdmin
        .from("client_equipment")
        .update({ num_serie: payload } as any)
        .eq("id", (firstRow as any).id);
    } else {
      await supabaseAdmin.from("client_equipment").insert({
        client_name: folderKey,
        tipo_maquina: "client_components_folder",
        num_serie: payload,
      } as any);
    }

    return { saved: changes };
  });

/**
 * Devuelve el listado ligero de partes de trabajo (sin fotos base64 ni firma completa)
 * para que la pantalla /partes cargue en milisegundos incluso con cientos de partes.
 */
export const listWorkReportsSummaryServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = context.userId;

    const [{ data: roleRow }, { data: profile }] = await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", uid)
        .eq("role", "admin")
        .maybeSingle(),
      supabaseAdmin
        .from("profiles")
        .select("can_work_reports, can_view_all_reports")
        .eq("id", uid)
        .maybeSingle(),
    ]);

    const isAdmin = !!roleRow;
    const canViewAll = isAdmin || !!(profile as any)?.can_view_all_reports;
    const canReports = isAdmin || !!(profile as any)?.can_work_reports;
    if (!canReports) return [];

    // Extraer en la base de datos solo los campos que usa el listado. Pedir `data`
    // completo descargaba fotos y firmas en base64 (varios MB) para después descartarlas.
    let q = supabaseAdmin
      .from("work_reports")
      .select("id, number, user_number, created_at, user_id, closed, tipo:summary_tipo, cliente:summary_cliente, tecnico:summary_tecnico")
      .order("created_at", { ascending: false });

    if (!canViewAll) {
      q = q.eq("user_id", uid);
    }

    const { data, error } = await q;
    if (error) throw error;

    return (data ?? []).map((r) => ({
      id: r.id as string,
      number: r.number as number,
      user_number: r.user_number as number | null,
      created_at: r.created_at as string,
      user_id: r.user_id as string,
      closed: !!r.closed,
      data: {
        tipo: (r as any).tipo ?? "cliente",
        cliente: (r as any).cliente ?? "",
        tecnico: (r as any).tecnico ?? "",
      },
    }));
  });
