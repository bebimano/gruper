import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildMaintenanceAlertMessage,
  computeCriticalStatus,
  getItemMaterials,
  type CriticalComponentItem,
} from "./critical-components";

const CRITICAL_KEY = "__CRITICAL_COMPONENTS_LIFESPAN__";
const GATEWAY = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";
const b64 = (s: string) =>
  btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
const hdr = (v: string) => (/^[\x00-\x7F]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);

function parseList(raw?: string | null): CriticalComponentItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function sendAlertEmail(
  supabaseAdmin: any,
  item: CriticalComponentItem
): Promise<string[]> {
  const key = process.env["LOVABLE_API_KEY"];
  const conn = process.env["GOOGLE_MAIL_API_KEY"];
  if (!key || !conn) {
    throw new Error("Gmail no está configurado en el servidor");
  }

  const [{ data: contacts }, { data: fixed }] = await Promise.all([
    supabaseAdmin.from("report_contacts").select("name, email"),
    supabaseAdmin.from("report_fixed_emails").select("email"),
  ]);

  const targetClient = (item.clientName || "").trim().toLowerCase();
  const exactContact = (contacts ?? []).find(
    (c: any) => String(c.name || "").trim().toLowerCase() === targetClient
  );
  const matchedContact =
    exactContact ||
    (targetClient.length >= 3
      ? (contacts ?? []).find((c: any) => {
          const n = String(c.name || "").trim().toLowerCase();
          return n.includes(targetClient) || targetClient.includes(n);
        })
      : undefined);
  const clientEmails = matchedContact?.email
    ? String(matchedContact.email)
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const extraEmails = item.notifyEmails
    ? item.notifyEmails
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const fixedEmails = (fixed ?? []).flatMap((f: any) =>
    String(f.email || "")
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const to = [...new Set([...extraEmails, ...fixedEmails, ...clientEmails])];
  if (!to.length) {
    throw new Error("No hay correos destinatarios configurados para enviar el aviso");
  }

  const st = computeCriticalStatus(item);
  const alertMsg = buildMaintenanceAlertMessage(item);
  const subjectStr = st.isOverdue
    ? `⚠️ URGENTE Mantenimiento vencido: ${item.componentName} — ${item.clientName || item.machineName}`
    : `🔧 Aviso mantenimiento preventivo (${st.remainingHours} h): ${item.componentName} — ${item.clientName || item.machineName}`;

  const mats = getItemMaterials(item);
  const matsLine =
    mats.length > 0
      ? `Materiales / Repuestos:\n${mats
          .map((m) => `  - ${m.qty ? `${m.qty}x ` : ""}${[m.code, m.name].filter(Boolean).join(" — ")}`)
          .join("\n")}`
      : null;

  const bodyStr = [
    "Hola,",
    "",
    alertMsg,
    "",
    `Cliente: ${item.clientName || "—"}`,
    `Máquina: ${item.machineName || "—"}`,
    `Componente: ${item.componentName}`,
    matsLine,
    `Horómetro actual: ${item.currentHours} h`,
    `Último cambio: ${item.lastResetHours} h`,
    `Vida útil configurada: ${item.lifespanHours} h`,
    `Próximo cambio previsto: ${st.nextChangeAt} h`,
    `Horas restantes: ${st.remainingHours} h`,
    "",
    "Este aviso se ha generado automáticamente desde Gruper Remote para programar el mantenimiento antes de una avería.",
    "",
    "Un saludo,",
    "SAT Gruper",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const mime = [
    `To: ${to.join(", ")}`,
    `Subject: ${hdr(subjectStr)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64(bodyStr),
  ].join("\r\n");

  const raw = btoa(mime).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const res = await fetch(`${GATEWAY}/users/me/messages/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "X-Connection-Api-Key": conn,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw }),
  });
  if (!res.ok) {
    const t = await res.text();
    console.error(`Gmail maintenance alert failed [${res.status}]: ${t}`);
    throw new Error(`No se pudo enviar el correo (${res.status})`);
  }

  return to;
}

const criticalItemSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
  clientName: z.string(),
  machineName: z.string(),
  componentName: z.string().min(1),
  materials: z
    .array(
      z.object({
        code: z.string(),
        name: z.string(),
        qty: z.string().optional(),
      })
    )
    .optional(),
  materialCode: z.string().optional(),
  materialName: z.string().optional(),
  lifespanHours: z.number().min(1),
  lastResetHours: z.number().min(0),
  currentHours: z.number().min(0),
  warningThresholdHours: z.number().min(0),
  notifyPopup: z.boolean(),
  notifyEmail: z.boolean(),
  notifyEmails: z.string().optional(),
  notifyWhatsapp: z.boolean(),
  whatsappPhone: z.string().optional(),
  visibleToUserIds: z.array(z.string()).optional(),
  details: z.string().optional(),
  timerRunning: z.boolean().optional(),
  timerStartedAt: z.string().optional(),
  timerElapsedSeconds: z.number().optional(),
  lastUpdatedAt: z.string(),
  lastAlertSentAt: z.string().optional(),
  history: z
    .array(
      z.object({
        date: z.string(),
        hours: z.number(),
        note: z.string().optional(),
        reportId: z.string().optional(),
      })
    )
    .optional(),
});

async function persistList(supabaseAdmin: any, items: CriticalComponentItem[]) {
  const payload = JSON.stringify(items);
  const { data: existingRows, error: fetchErr } = await supabaseAdmin
    .from("client_equipment")
    .select("id")
    .eq("client_name", CRITICAL_KEY);
  if (fetchErr) throw fetchErr;

  if (existingRows && existingRows.length > 0) {
    const [first, ...rest] = existingRows;
    const { error } = await supabaseAdmin
      .from("client_equipment")
      .update({ num_serie: payload } as any)
      .eq("id", first.id);
    if (error) throw error;
    if (rest.length > 0) {
      await supabaseAdmin
        .from("client_equipment")
        .delete()
        .in("id", rest.map((r: any) => r.id));
    }
  } else {
    const { error } = await supabaseAdmin.from("client_equipment").insert({
      client_name: CRITICAL_KEY,
      tipo_maquina: "critical_components",
      num_serie: payload,
    } as any);
    if (error) throw error;
  }
}

export const getCriticalComponentsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", CRITICAL_KEY)
      .limit(1)
      .maybeSingle();

    return parseList((row as any)?.num_serie);
  });

export const saveCriticalComponentsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ items: z.array(criticalItemSchema) }).parse(d)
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

    await persistList(supabaseAdmin, data.items as CriticalComponentItem[]);
    return { ok: true };
  });

/**
 * Admin: Inicia, pausa o reinicia el descuento automático de tiempo de un componente crítico.
 */
export const controlCriticalTimerServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().min(1),
        action: z.enum(["start", "pause", "reset"]),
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

    const { data: row } = await supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", CRITICAL_KEY)
      .limit(1)
      .maybeSingle();

    const items = parseList((row as any)?.num_serie);
    const idx = items.findIndex((x) => x.id === data.id);
    if (idx === -1) throw new Error("Componente crítico no encontrado");

    const curr = items[idx]!;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const runningSec =
      curr.timerRunning && curr.timerStartedAt
        ? Math.max(0, (nowMs - Date.parse(curr.timerStartedAt)) / 1000)
        : 0;
    const accumulated = Math.max(0, Number(curr.timerElapsedSeconds) || 0) + runningSec;

    if (data.action === "start") {
      items[idx] = {
        ...curr,
        timerRunning: true,
        timerStartedAt: nowIso,
        timerElapsedSeconds: Math.max(0, Number(curr.timerElapsedSeconds) || 0),
        lastUpdatedAt: nowIso,
      };
    } else if (data.action === "pause") {
      items[idx] = {
        ...curr,
        timerRunning: false,
        timerStartedAt: undefined,
        timerElapsedSeconds: accumulated,
        lastUpdatedAt: nowIso,
      };
    } else {
      items[idx] = {
        ...curr,
        timerRunning: false,
        timerStartedAt: undefined,
        timerElapsedSeconds: 0,
        lastResetHours: curr.currentHours,
        lastUpdatedAt: nowIso,
        history: [
          ...(curr.history ?? []),
          {
            date: nowIso,
            hours: curr.currentHours,
            note: "Contador reiniciado",
          },
        ],
      };
    }

    await persistList(supabaseAdmin, items);
    return { ok: true, item: items[idx] };
  });

/**
 * Envía manualmente un correo de aviso preventivo para un componente crítico.
 */
export const sendCriticalAlertEmailServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", CRITICAL_KEY)
      .limit(1)
      .maybeSingle();

    const items = parseList((row as any)?.num_serie);
    const idx = items.findIndex((x) => x.id === data.id);
    if (idx === -1) throw new Error("Componente crítico no encontrado");

    const to = await sendAlertEmail(supabaseAdmin, items[idx]!);
    items[idx] = { ...items[idx]!, lastAlertSentAt: new Date().toISOString() };
    await persistList(supabaseAdmin, items);

    return { ok: true, to };
  });

/**
 * Actualiza el horómetro de todos los componentes críticos que coincidan con el cliente/máquina del parte.
 * Si un componente entra en zona de aviso o vencido y tiene correo activado, envía aviso automático.
 */
export const recordHorometroFromReportServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        clientName: z.string(),
        machineNames: z.array(z.string()).optional(),
        horometro: z.string(),
        reportId: z.string().optional(),
      })
      .parse(d)
  )
  .handler(async ({ data }) => {
    const cleanedNum = Number(
      String(data.horometro || "")
        .replace(/[^\d.,]/g, "")
        .replace(",", ".")
    );
    if (!Number.isFinite(cleanedNum) || cleanedNum <= 0) {
      return { updated: 0, alertsTriggered: 0 };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", CRITICAL_KEY)
      .limit(1)
      .maybeSingle();

    const items = parseList((row as any)?.num_serie);
    if (items.length === 0) return { updated: 0, alertsTriggered: 0 };

    const clientNorm = data.clientName.trim().toLowerCase();
    const machineNorms = (data.machineNames ?? [])
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);

    const nowIso = new Date().toISOString();
    let updated = 0;
    let alertsTriggered = 0;

    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      if (!it.enabled) continue;

      const itClient = (it.clientName || "").trim().toLowerCase();
      if (!itClient) continue;
      const clientMatches =
        itClient === clientNorm ||
        (clientNorm.length >= 3 && (itClient.includes(clientNorm) || clientNorm.includes(itClient)));
      if (!clientMatches) continue;

      const itMachine = (it.machineName || "").trim().toLowerCase();
      const machineMatches =
        !itMachine ||
        machineNorms.length === 0 ||
        machineNorms.some((mn) => mn.includes(itMachine) || itMachine.includes(mn));
      if (!machineMatches) continue;

      const hist = Array.isArray(it.history) ? [...it.history] : [];
      const lastEntry = hist[hist.length - 1];
      if (data.reportId && lastEntry?.reportId === data.reportId) {
        hist[hist.length - 1] = {
          ...lastEntry,
          date: nowIso,
          hours: cleanedNum,
        };
      } else if (!lastEntry || lastEntry.hours !== cleanedNum) {
        hist.push({
          date: nowIso,
          hours: cleanedNum,
          note: "Registrado desde parte",
          ...(data.reportId ? { reportId: data.reportId } : {}),
        });
      }

      const nextItem: CriticalComponentItem = {
        ...it,
        currentHours: cleanedNum,
        lastUpdatedAt: nowIso,
        history: hist,
      };
      const st = computeCriticalStatus(nextItem);
      if (st.isWarning) {
        alertsTriggered += 1;
        // Evitar spam: solo reenviar correo automático si han pasado > 12 h desde el último aviso
        const lastSentMs = it.lastAlertSentAt ? new Date(it.lastAlertSentAt).getTime() : 0;
        const canSendAutoEmail =
          it.notifyEmail && (!lastSentMs || Date.now() - lastSentMs > 12 * 60 * 60 * 1000);
        if (canSendAutoEmail) {
          try {
            await sendAlertEmail(supabaseAdmin, nextItem);
            nextItem.lastAlertSentAt = nowIso;
          } catch (mailErr) {
            console.warn("No se pudo enviar email automático de componente crítico:", mailErr);
          }
        }
      }

      items[i] = nextItem;
      updated += 1;
    }

    if (updated > 0) {
      await persistList(supabaseAdmin, items);
    }

    return { updated, alertsTriggered };
  });

/**
 * Devuelve alertas activas (pop-up) para administradores y trabajadores.
 */
export const getActiveCriticalAlertsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: roleRow }, { data: profile }, { data: row }] = await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .eq("role", "admin")
        .maybeSingle(),
      supabaseAdmin
        .from("profiles")
        .select("username, can_work_reports")
        .eq("id", context.userId)
        .maybeSingle(),
      supabaseAdmin
        .from("client_equipment")
        .select("num_serie")
        .eq("client_name", CRITICAL_KEY)
        .limit(1)
        .maybeSingle(),
    ]);

    const isAdmin = !!roleRow;
    const canReports = isAdmin || !!(profile as any)?.can_work_reports;
    const myUsername = String((profile as any)?.username || "").trim().toLowerCase();

    const items = parseList((row as any)?.num_serie);
    return items.filter((it) => {
      if (!it.enabled || !it.notifyPopup) return false;
      const st = computeCriticalStatus(it);
      if (!st.isWarning) return false;
      if (isAdmin || canReports) return true;
      const itClient = (it.clientName || "").trim().toLowerCase();
      return (
        (Array.isArray(it.visibleToUserIds) && it.visibleToUserIds.includes(context.userId)) ||
        (!!myUsername &&
          !!itClient &&
          (itClient === myUsername || itClient.includes(myUsername) || myUsername.includes(itClient)))
      );
    });
  });

/**
 * Admin: Lista todos los usuarios del portal (clientes y trabajadores) para elegir quién ve cada componente.
 */
export const listAllPortalUsersServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: adminRole } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!adminRole) return [];

    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, username")
      .order("username");

    return (profiles ?? []).map((p: any) => ({
      id: p.id as string,
      username: String(p.username || "").trim(),
    }));
  });

/**
 * Devuelve los componentes críticos visibles en la pantalla principal del usuario autenticado.
 */
export const getMyPortalCriticalComponentsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: row }, { data: roleRow }] = await Promise.all([
      supabaseAdmin
        .from("client_equipment")
        .select("num_serie")
        .eq("client_name", CRITICAL_KEY)
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", context.userId)
        .eq("role", "admin")
        .maybeSingle(),
    ]);

    const items = parseList((row as any)?.num_serie).filter((it) => it.enabled);
    const isAdmin = !!roleRow;

    if (isAdmin) {
      // Admin ve los que tienen visibilidad asignada o todos si quiere supervisar
      return items.filter(
        (it) =>
          !Array.isArray(it.visibleToUserIds) ||
          it.visibleToUserIds.length === 0 ||
          it.visibleToUserIds.includes(context.userId)
      );
    }

    return items.filter(
      (it) =>
        Array.isArray(it.visibleToUserIds) && it.visibleToUserIds.includes(context.userId)
    );
  });
