import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendPush } from "./push.server";
import { formatReportNumber } from "./worker-initials";
import type { ReminderTimeUnit, ReportRemindersConfig } from "./reports.functions";

const REMINDERS_CONFIG_KEY = "__REPORT_REMINDERS_CONFIG__";
const SENT_PREFIX = "__PUSH_REM_SENT__";

function toMs(value: number, unit: ReminderTimeUnit): number {
  if (unit === "seconds") return value * 1000;
  if (unit === "minutes") return value * 60 * 1000;
  return value * 60 * 60 * 1000;
}

function formatElapsed(ms: number): string {
  const sec = Math.max(1, Math.floor(ms / 1000));
  if (sec < 60) return `${sec} seg`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin > 0 ? `${h} h ${remMin} min` : `${h} h`;
}

function parseConfig(raw?: string | null): ReportRemindersConfig {
  const fallback: ReportRemindersConfig = {
    rules: [
      { enabled: true, value: 5, unit: "minutes" },
      { enabled: true, value: 24, unit: "hours" },
      { enabled: false, value: 1, unit: "hours" },
      { enabled: false, value: 48, unit: "hours" },
    ],
    applyToAll: true,
    enabledUserIds: [],
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    const rawRules = Array.isArray(parsed?.rules) ? parsed.rules : [];
    const rules = [0, 1, 2, 3].map((idx) => {
      const r = rawRules[idx] || fallback.rules[idx]!;
      const unit: ReminderTimeUnit =
        r?.unit === "seconds" || r?.unit === "minutes" || r?.unit === "hours"
          ? r.unit
          : fallback.rules[idx]!.unit;
      const valNum = Number(r?.value);
      return {
        enabled: typeof r?.enabled === "boolean" ? r.enabled : fallback.rules[idx]!.enabled,
        value: Number.isFinite(valNum) && valNum > 0 ? valNum : fallback.rules[idx]!.value,
        unit,
      };
    }) as ReportRemindersConfig["rules"];

    return {
      rules,
      applyToAll: typeof parsed?.applyToAll === "boolean" ? parsed.applyToAll : true,
      enabledUserIds: Array.isArray(parsed?.enabledUserIds)
        ? parsed.enabledUserIds.filter((id: unknown) => typeof id === "string")
        : [],
    };
  } catch {
    return fallback;
  }
}

/**
 * Revisa en el servidor todos los partes abiertos o sin firmar de los últimos 14 días
 * y envía notificaciones push FCM de alta prioridad (incluso con la app cerrada del todo).
 */
export async function dispatchDueReportRemindersPush(): Promise<{ checked: number; sent: number }> {
  const cutoffIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: cfgRow }, { data: reports, error: repErr }] = await Promise.all([
    supabaseAdmin
      .from("client_equipment")
      .select("num_serie")
      .eq("client_name", REMINDERS_CONFIG_KEY)
      .limit(1)
      .maybeSingle(),
    supabaseAdmin
      .from("work_reports")
      .select("id, user_id, number, user_number, created_at, closed, data")
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (repErr) throw repErr;

  const config = parseConfig((cfgRow as any)?.num_serie);
  const enabledRules = config.rules
    .map((rule, idx) => ({ rule, idx, threshold: toMs(rule.value, rule.unit) }))
    .filter((item) => item.rule.enabled);

  if (enabledRules.length === 0) {
    return { checked: 0, sent: 0 };
  }

  const pending = (reports ?? []).filter((r) => {
    const d = (r.data as any) || {};
    if (r.closed && d.firma) return false;
    return config.applyToAll || config.enabledUserIds.includes(r.user_id);
  });

  if (pending.length === 0) {
    return { checked: 0, sent: 0 };
  }

  const userIds = [...new Set(pending.map((r) => r.user_id))];
  const sentKeysLookup = pending.map((r) => `${SENT_PREFIX}${r.id}`);

  const [{ data: sentRows }, { data: tokenRows }, { data: profileRows }, { data: initialsRows }] =
    await Promise.all([
      supabaseAdmin
        .from("client_equipment")
        .select("id, client_name, num_serie")
        .in("client_name", sentKeysLookup),
      supabaseAdmin.from("push_tokens").select("user_id, token").in("user_id", userIds),
      supabaseAdmin.from("profiles").select("id, username").in("id", userIds),
      supabaseAdmin
        .from("client_equipment")
        .select("client_name, num_serie")
        .in(
          "client_name",
          userIds.map((uid) => `__INITIALS__${uid}`)
        ),
    ]);

  const sentMap = new Map<string, { rowId: string; keys: string[] }>();
  for (const row of sentRows ?? []) {
    const repId = String((row as any).client_name || "").replace(SENT_PREFIX, "");
    let keys: string[] = [];
    try {
      const arr = JSON.parse((row as any).num_serie || "[]");
      if (Array.isArray(arr)) keys = arr.filter((k) => typeof k === "string");
    } catch {}
    sentMap.set(repId, { rowId: (row as any).id, keys });
  }

  const tokensByUser = new Map<string, string[]>();
  for (const t of tokenRows ?? []) {
    const arr = tokensByUser.get(t.user_id) ?? [];
    arr.push(t.token);
    tokensByUser.set(t.user_id, arr);
  }

  const usernameMap = new Map<string, string>();
  for (const p of profileRows ?? []) {
    usernameMap.set(p.id, p.username || "");
  }

  const initialsMap = new Map<string, string>();
  for (const row of initialsRows ?? []) {
    const uid = String((row as any).client_name || "").replace("__INITIALS__", "");
    const val = String((row as any).num_serie || "").trim().toUpperCase();
    if (uid && val) initialsMap.set(uid, val);
  }

  const now = Date.now();
  let totalSent = 0;

  for (const rep of pending) {
    const tokens = tokensByUser.get(rep.user_id) ?? [];
    if (tokens.length === 0) continue;

    const createdMs = new Date(rep.created_at).getTime();
    if (isNaN(createdMs)) continue;
    const elapsedMs = now - createdMs;
    if (elapsedMs < 0) continue;

    const sentEntry = sentMap.get(rep.id);
    const alreadySent = new Set(sentEntry?.keys ?? []);

    // Reglas vencidas aún no enviadas, ordenadas de mayor a menor umbral
    const dueRules = enabledRules
      .filter((item) => elapsedMs >= item.threshold)
      .sort((a, b) => b.threshold - a.threshold);

    const unsent = dueRules.filter(
      (item) => !alreadySent.has(`${item.idx}_${item.rule.value}${item.rule.unit}`)
    );
    if (unsent.length === 0) continue;

    // Enviar la alerta más relevante (mayor umbral alcanzado) y marcar todas las alcanzadas hasta ahora
    const d = (rep.data as any) || {};
    const username = usernameMap.get(rep.user_id) || "";
    const initials = initialsMap.get(rep.user_id) || username.slice(0, 2).toUpperCase();
    const rawNum = rep.user_number ?? rep.number;
    const formattedNum = formatReportNumber(initials, rep.created_at, rawNum) || String(rawNum);
    const cliente = String(d.cliente || "").trim() || "Sin cliente";
    const statusText = !d.firma ? "sin firmar" : "sin cerrar";
    const elapsedText = formatElapsed(elapsedMs);

    const title = `⏰ Parte Nº ${formattedNum} pendiente`;
    const body = `${cliente} · Lleva ${elapsedText} ${statusText}. Pulsa para abrirlo.`;
    const link = `/parte/${rep.id}`;

    try {
      const dead = await sendPush(tokens, title, body, link);
      if (dead.length > 0) {
        await supabaseAdmin.from("push_tokens").delete().in("token", dead);
      }
      totalSent += tokens.length;

      // Guardar que estas reglas ya se notificaron por push
      for (const item of dueRules) {
        alreadySent.add(`${item.idx}_${item.rule.value}${item.rule.unit}`);
      }
      const nextJson = JSON.stringify(Array.from(alreadySent));
      if (sentEntry) {
        await supabaseAdmin
          .from("client_equipment")
          .update({ num_serie: nextJson } as any)
          .eq("id", sentEntry.rowId);
      } else {
        await supabaseAdmin.from("client_equipment").insert({
          client_name: `${SENT_PREFIX}${rep.id}`,
          tipo_maquina: "push_reminder_sent",
          num_serie: nextJson,
        } as any);
      }
    } catch (err) {
      console.error("Error enviando push de recordatorio:", err);
    }
  }

  return { checked: pending.length, sent: totalSent };
}
