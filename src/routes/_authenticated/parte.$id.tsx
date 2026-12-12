import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus, Printer, Trash2, X, Cpu, Download, Mail, Send, Clock, Car, FileText, Wrench, Save, Check, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useMe } from "@/lib/useRole";
import { emptyDia, emptyLinea, emptyMaquina, emptyReport, normalizeReport, type Linea, type MaquinaItem, type WorkReport } from "@/lib/work-report";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { SignaturePad } from "@/components/SignaturePad";
import { MaterialPicker } from "@/components/MaterialPicker";
import { useFixedEmails } from "@/components/FixedEmailsAdmin";
import { useReportContacts } from "@/components/ReportContactsAdmin";
import { useClientEquipment } from "@/components/ClientEquipmentAdmin";
import { useVehicles } from "@/lib/vehicles";
import { useServerFn } from "@tanstack/react-start";
import { buildReportPdf, downloadReportPdf, getReportFilename } from "@/lib/report-pdf";
import { sendReportEmail } from "@/lib/report-email.functions";
import { notifyEvent } from "@/lib/notify.functions";
import {
  logReportOpen,
  getNextReportNumberServer,
  getSmartKeywordsConfigServer,
  getClientComponentsFolderServer,
  syncReportClientComponentsServer,
} from "@/lib/reports.functions";
import { DEFAULT_SMART_KEYWORDS_CONFIG } from "@/lib/smart-keywords";
import { SmartTrabajoLine } from "@/components/SmartTrabajoLine";
import { useWorkerInitials, formatReportNumber } from "@/lib/worker-initials";
import {
  cacheSingleReport,
  getCachedSingleReport,
  getOfflineReportById,
  isOfflineError,
  upsertOfflineReport,
} from "@/lib/offline-reports";
import { ReportPhotos } from "@/components/ReportPhotos";
import { WorkTimeTracker } from "@/components/WorkTimeTracker";
import { calculateWorkerHours } from "@/lib/time-calculator";
import { DietasGastosSelector } from "@/components/DietasGastosSelector";
import { SettingsDropdown } from "@/components/SettingsDropdown";

export const Route = createFileRoute("/_authenticated/parte/$id")({
  head: () => ({
    meta: [
      { title: "Parte de trabajo — Gruper Remote" },
      { name: "description", content: "Parte de trabajo del servicio de asistencia técnica Gruper." },
      { property: "og:title", content: "Parte de trabajo — Gruper Remote" },
      { property: "og:description", content: "Parte de trabajo del servicio de asistencia técnica Gruper." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Parte,
});

function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">
        {label} {required && <span className="text-destructive font-bold">*</span>}
      </span>
      <Input type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-background p-4 space-y-3 print:border-0 print:p-0">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Parte() {
  const { id } = Route.useParams();
  const isNew = id === "nuevo";
  const me = useMe();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [r, setR] = useState<WorkReport | null>(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [closingConfirmOpen, setClosingConfirmOpen] = useState(false);
  const [showSecondWorker, setShowSecondWorker] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const lastSavedJsonRef = useRef<string | null>(null);
  const autoSavingRef = useRef(false);
  const latestRRef = useRef<WorkReport | null>(null);
  latestRRef.current = r;
  const sendFn = useServerFn(sendReportEmail);
  const notifyFn = useServerFn(notifyEvent);
  const logOpenFn = useServerFn(logReportOpen);
  const getNextNumFn = useServerFn(getNextReportNumberServer);
  const fetchSmartKeywordsFn = useServerFn(getSmartKeywordsConfigServer);
  const fetchClientCompFolderFn = useServerFn(getClientComponentsFolderServer);
  const syncClientCompFn = useServerFn(syncReportClientComponentsServer);

  const smartKeywordsQuery = useQuery({
    queryKey: ["smart-keywords-config"],
    enabled: !!me.data?.id,
    staleTime: 5 * 60 * 1000,
    queryFn: () => fetchSmartKeywordsFn().catch(() => DEFAULT_SMART_KEYWORDS_CONFIG),
  });
  const smartCfg = smartKeywordsQuery.data ?? DEFAULT_SMART_KEYWORDS_CONFIG;
  const smartKeywordsEnabled =
    !!me.data?.id &&
    (smartCfg.applyToAll || smartCfg.enabledUserIds.includes(me.data.id));

  useEffect(() => {
    if (!isNew && id && id !== "nuevo") {
      logOpenFn({ data: { id } }).catch((err) => {
        console.error("Error logging report open:", err);
      });
    }
  }, [id, isNew]);

  const isOfflineId = id.startsWith("offline-");

  const existing = useQuery({
    queryKey: ["work-report", id],
    enabled: !isNew,
    queryFn: async () => {
      if (isOfflineId) {
        const local = getOfflineReportById(id);
        if (!local) return null;
        return {
          id: local.localId,
          number: 0,
          user_number: null,
          user_id: local.userId,
          created_at: local.createdAt,
          closed: local.closed,
          data: local.report as unknown as Json,
          edit_requested: false,
          edit_used: false,
          updated_at: local.updatedAt,
        };
      }
      try {
        const { data, error } = await supabase.from("work_reports").select("*").eq("id", id).maybeSingle();
        if (error) throw error;
        if (data) cacheSingleReport(id, data);
        return data;
      } catch (err) {
        if (isOfflineError(err)) {
          const local = getOfflineReportById(id);
          if (local) {
            return {
              id: local.localId,
              number: 0,
              user_number: null,
              user_id: local.userId,
              created_at: local.createdAt,
              closed: local.closed,
              data: local.report as unknown as Json,
              edit_requested: false,
              edit_used: false,
              updated_at: local.updatedAt,
            };
          }
          return getCachedSingleReport(id);
        }
        throw err;
      }
    },
  });

  const creator = useQuery({
    queryKey: ["creator-username", existing.data?.user_id],
    enabled: !isNew && !!existing.data?.user_id,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("username").eq("id", existing.data!.user_id).maybeSingle();
      return data?.username ?? "";
    },
  });

  const { getInitials, workerList } = useWorkerInitials();
  const creatorName = isNew
    ? (me.data?.username ?? "")
    : (creator.data || (existing.data?.user_id === me.data?.id ? me.data?.username ?? "" : "Usuario"));

  const creatorUserId = existing.data?.user_id || me.data?.id;
  const creatorInitials = getInitials(creatorUserId, creatorName);
  const rawNum = existing.data ? (existing.data.user_number ?? existing.data.number) : null;
  const formattedReportNum = rawNum !== null ? formatReportNumber(creatorInitials, existing.data?.created_at, rawNum) : null;
  const reportNum = formattedReportNum ?? rawNum;

  const contacts = useReportContacts();
  const fixedEmails = useFixedEmails();
  const { vehicles } = useVehicles();
  // Load all client equipment to filter by selected client
  const allEquipment = useClientEquipment();
  const normalizedClient = (r?.cliente ?? "").trim().toLowerCase();
  const exactEquipment = (allEquipment.data ?? []).filter(
    (eq) => eq.client_name.trim().toLowerCase() === normalizedClient,
  );
  const clientEquipment =
    exactEquipment.length > 0 || normalizedClient.length < 3
      ? exactEquipment
      : (allEquipment.data ?? []).filter((eq) => {
          const eqName = eq.client_name.trim().toLowerCase();
          return eqName.includes(normalizedClient) || normalizedClient.includes(eqName);
        });
  const clientCompFolder = useQuery({
    queryKey: ["client-components-folder", r?.cliente?.trim().toLowerCase() ?? ""],
    enabled: !!r?.cliente?.trim(),
    staleTime: 60 * 1000,
    queryFn: () =>
      fetchClientCompFolderFn({ data: { clientName: r!.cliente } }).catch(() => ({
        enabled: false,
        items: [],
      })),
  });

  useEffect(() => {
    if (isNew && me.data && !r) {
      setR(emptyReport(me.data.username.toUpperCase()));
    }
    if (!isNew && existing.data && !r) {
      const normalized = normalizeReport(existing.data.data);
      lastSavedJsonRef.current = JSON.stringify(normalized);
      setR(normalized);
    }
  }, [isNew, me.data, existing.data, r]);

  // Helper compartido para autoguardado silencioso sin enviar
  const hasAnyReportContent = (rep: WorkReport): boolean => {
    if (rep.cliente?.trim() || rep.vehiculo?.trim() || rep.direccion?.trim() || rep.de?.trim()) return true;
    if (rep.observaciones?.trim() || rep.solicitadoPor?.trim() || rep.firma) return true;
    if ((rep.fotos ?? []).length > 0) return true;
    if (rep.trabajos?.some((t) => t.descripcion?.trim())) return true;
    if (rep.materialesLista?.some((m) => m.descripcion?.trim() || m.codigo?.trim())) return true;
    if (rep.dias?.some((d) => d.idaDe || d.idaA || d.vueltaDe || d.vueltaA || d.mananaDe || d.tardeDe)) return true;
    return false;
  };

  const saveOfflineLocal = (
    targetReport: WorkReport,
    closedFlag: boolean,
    pendingEmailFlag: boolean
  ): string => {
    const existingOffline = !isNew ? getOfflineReportById(id) : null;
    const localId = existingOffline?.localId || (isNew ? `offline-${Date.now()}` : id);
    const remoteId = existingOffline?.remoteId || (!isNew && !isOfflineId ? id : undefined);
    const nowIso = new Date().toISOString();

    upsertOfflineReport({
      localId,
      ...(remoteId ? { remoteId } : {}),
      userId: creatorUserId || me.data?.id || "",
      creatorName: creatorName || me.data?.username || "",
      creatorInitials: creatorInitials || "",
      report: targetReport,
      closed: closedFlag,
      pendingSync: true,
      pendingEmail: pendingEmailFlag || !!existingOffline?.pendingEmail,
      createdAt: existing.data?.created_at || existingOffline?.createdAt || nowIso,
      updatedAt: nowIso,
    });

    lastSavedJsonRef.current = JSON.stringify(targetReport);
    qc.invalidateQueries({ queryKey: ["work-reports"] });
    if (isNew) {
      navigate({ to: "/parte/$id", params: { id: localId }, replace: true });
    } else {
      qc.invalidateQueries({ queryKey: ["work-report", id] });
    }
    return localId;
  };

  const runSilentAutoSave = async (requireClient: boolean) => {
    const currentR = latestRRef.current;
    if (!currentR || !me.data) return;
    const isAlreadyClosed = !!existing.data?.closed;
    const userIsAdmin = !!me.data.isAdmin;
    const isLocked = isAlreadyClosed && !userIsAdmin;
    if (isLocked || saving || sending || closingConfirmOpen || autoSavingRef.current) return;
    if (requireClient && !currentR.cliente?.trim()) return;
    if (!requireClient && !hasAnyReportContent(currentR)) return;

    const currentJson = JSON.stringify(currentR);
    if (lastSavedJsonRef.current === currentJson) return;

    autoSavingRef.current = true;
    setAutoSaveStatus("saving");
    try {
      if (isOfflineId) {
        saveOfflineLocal(currentR, isAlreadyClosed, false);
        setAutoSaveStatus("saved");
        return;
      }

      const payload = currentR as unknown as NonNullable<Json>;
      let res;
      if (isNew) {
        let userNumber: number | undefined;
        try {
          const numResult = await getNextNumFn();
          userNumber = numResult.nextNumber;
        } catch {
          // Usar numeración por defecto si falla
        }
        res = await supabase
          .from("work_reports")
          .insert({
            data: payload,
            closed: false,
            ...(userNumber !== undefined ? { user_number: userNumber } : {}),
          })
          .select("id, number, user_number")
          .single();
      } else {
        res = await supabase
          .from("work_reports")
          .update({
            data: payload,
            closed: isAlreadyClosed,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .select("id, number, user_number")
          .single();
      }
      if (res.error) throw res.error;
      lastSavedJsonRef.current = currentJson;
      if (currentR.cliente?.trim()) {
        syncClientCompFn({
          data: {
            clientName: currentR.cliente,
            reportId: res.data.id,
            trabajos: currentR.trabajos ?? [],
          },
        }).catch(() => {});
      }
      if (isNew) {
        qc.invalidateQueries({ queryKey: ["work-reports"] });
        notifyFn({ data: { event: "new_report", id: res.data.id } }).catch(() => {});
        navigate({ to: "/parte/$id", params: { id: res.data.id }, replace: true });
      }
      setAutoSaveStatus("saved");
    } catch (err) {
      if (isOfflineError(err)) {
        saveOfflineLocal(currentR, isAlreadyClosed, false);
        setAutoSaveStatus("saved");
      } else {
        console.warn("Error en autoguardado:", err);
        setAutoSaveStatus("idle");
      }
    } finally {
      autoSavingRef.current = false;
    }
  };

  // Autoguardado inmediato (1.1s) en cuanto se introduce el cliente (trabajo o taller)
  useEffect(() => {
    if (!r?.cliente?.trim()) return;
    const timer = window.setTimeout(() => {
      void runSilentAutoSave(true);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [r, id, isNew, saving, sending, closingConfirmOpen, existing.data?.closed, me.data]);

  // Autoguardado periódico cada 30 segundos y al pasar a segundo plano por si se cierra la app
  useEffect(() => {
    if (!me.data) return;
    const interval = window.setInterval(() => {
      void runSilentAutoSave(false);
    }, 30_000);

    const handleBackground = () => {
      if (document.visibilityState === "hidden") {
        void runSilentAutoSave(false);
      }
    };
    const handlePageHide = () => {
      void runSilentAutoSave(false);
    };

    document.addEventListener("visibilitychange", handleBackground);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleBackground);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [id, isNew, saving, sending, closingConfirmOpen, existing.data?.closed, me.data]);

  if (existing.isError && !r) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="font-medium">No se ha podido abrir el parte</p>
        <p className="text-sm text-muted-foreground">Comprueba tu conexión y vuelve a intentarlo.</p>
        <Button type="button" variant="outline" onClick={() => void existing.refetch()}>Reintentar</Button>
      </main>
    );
  }

  if (!r) return <p className="p-8 text-center text-muted-foreground">{existing.isFetched && !existing.data ? "Parte no encontrado" : "Cargando…"}</p>;
  const workerHours = calculateWorkerHours(r);

  const closed = !!existing.data?.closed;
  const isAdmin = !!me.data?.isAdmin;
  const locked = closed && !isAdmin;
  const set = <K extends keyof WorkReport>(k: K, v: WorkReport[K]) => setR({ ...r, [k]: v });
  const f = (k: keyof WorkReport) => ({ value: r[k] as string, onChange: (v: string) => set(k, v as never) });
  const contactEmail = contacts.data?.find((c) => c.name.trim().toLowerCase() === r.cliente.trim().toLowerCase())?.email;

  async function sendEmail() {
    const isTaller = r?.tipo === "taller";
    const fixed = (fixedEmails.data ?? []).map((x: { email: string }) => x.email);
    if (isTaller) {
      if (!fixed.length) {
        toast.error("No hay correos fijos configurados para enviar partes de taller.");
        return;
      }
    } else {
      if (!contactEmail && !fixed.length) {
        toast.error("No hay correos asociados. Pídeselos al administrador.");
        return;
      }
    }
    setSending(true);
    try {
      if (isOfflineId) {
        saveOfflineLocal(r!, !!existing.data?.closed, true);
        toast.info("Sin conexión: el envío del parte queda en cola y saldrá automáticamente al volver internet.");
        return;
      }
      const pdf = await buildReportPdf(r!, formattedReportNum ?? "", creatorName);
      const res = await sendFn({ data: { id, pdf } });
      toast.success(`Parte enviado a ${res.to.join(", ")}`);
    } catch (e) {
      if (isOfflineError(e)) {
        saveOfflineLocal(r!, !!existing.data?.closed, true);
        toast.info("Sin conexión: el envío del parte queda en cola y saldrá automáticamente al volver internet.");
      } else {
        toast.error(e instanceof Error ? e.message : "No se pudo enviar");
      }
    } finally { setSending(false); }
  }

  async function downloadPdf() {
    setDownloading(true);
    try {
      await downloadReportPdf(r!, formattedReportNum ?? "nuevo", creatorName);
      toast.success("PDF descargado");
    } catch (e) {
      toast.error("Error al generar el PDF");
    } finally {
      setDownloading(false);
    }
  }

  function handlePrint() {
    const originalTitle = document.title;
    document.title = getReportFilename(formattedReportNum ?? "nuevo", creatorName, r?.cliente, r?.tipo).replace(/\.pdf$/, "");
    window.print();
    setTimeout(() => { document.title = originalTitle; }, 1000);
  }

  async function requestEdit() {
    const { error } = await supabase.rpc("request_report_edit", { _id: id });
    if (error) { toast.error(error.message); return; }
    toast.success("Solicitud enviada al administrador");
    qc.invalidateQueries({ queryKey: ["work-report", id] });
  }

  async function saveDraft() {
    setSaving(true);
    try {
      const isAlreadyClosed = !!existing.data?.closed;
      if (isOfflineId) {
        saveOfflineLocal(r!, isAlreadyClosed, false);
        toast.success("Guardado en modo offline. Se subirá automáticamente al tener conexión.");
        return;
      }
      const payload = r as unknown as NonNullable<Json>;
      let res;
      if (isNew) {
        // Get the next configured report number for this worker
        let userNumber: number | undefined;
        try {
          const numResult = await getNextNumFn();
          userNumber = numResult.nextNumber;
        } catch (e) {
          console.warn("Could not get next report number, using default:", e);
        }
        res = await supabase
          .from("work_reports")
          .insert({
            data: payload,
            closed: false,
            ...(userNumber !== undefined ? { user_number: userNumber } : {}),
          })
          .select("id, number, user_number")
          .single();
      } else {
        res = await supabase
          .from("work_reports")
          .update({
            data: payload,
            closed: isAlreadyClosed,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .select("id, number, user_number")
          .single();
      }
      if (res.error) throw res.error;
      if (r!.cliente?.trim()) {
        syncClientCompFn({
          data: {
            clientName: r!.cliente,
            reportId: res.data.id,
            trabajos: r!.trabajos ?? [],
          },
        }).catch(() => {});
      }
      toast.success(isAlreadyClosed ? "Cambios guardados sin enviar" : "Borrador guardado");
      qc.invalidateQueries({ queryKey: ["work-reports"] });
      qc.invalidateQueries({ queryKey: ["work-report", res.data.id] });
      if (isNew) notifyFn({ data: { event: "new_report", id: res.data.id } }).catch(() => {});
      if (isNew) navigate({ to: "/parte/$id", params: { id: res.data.id }, replace: true });
    } catch (e) {
      if (isOfflineError(e)) {
        saveOfflineLocal(r!, !!existing.data?.closed, false);
        toast.success("Guardado en modo offline. Se subirá automáticamente al tener conexión.");
      } else {
        toast.error(e instanceof Error ? e.message : "Error al guardar");
      }
    } finally {
      setSaving(false);
    }
  }

  function handleStartClose() {
    if (r!.tipo !== "taller" && !r!.vehiculo?.trim()) {
      toast.error("Debes indicar el vehículo antes de cerrar el parte");
      return;
    }
    if (!r!.de?.trim()) {
      toast.error("Debes indicar la población antes de cerrar el parte");
      return;
    }
    if (!r!.tecnico?.trim()) {
      toast.error("Debes indicar el técnico antes de cerrar el parte");
      return;
    }
    if (!r!.firma) {
      toast.error("Falta la firma del cliente antes de cerrar");
      return;
    }
    setClosingConfirmOpen(true);
  }

  async function executeSaveAndClose(selectedTipo: "trabajo" | "taller") {
    setClosingConfirmOpen(false);
    setSaving(true);
    const updatedReport: WorkReport = {
      ...r!,
      tipo: selectedTipo,
    };
    setR(updatedReport);

    try {
      if (isOfflineId) {
        saveOfflineLocal(updatedReport, true, true);
        toast.success("Parte cerrado en modo offline. Se sincronizará y enviará automáticamente al tener conexión.");
        return;
      }

      const payload = updatedReport as unknown as NonNullable<Json>;
      let res;
      if (isNew) {
        // Get the next configured report number for this worker
        let userNumber: number | undefined;
        try {
          const numResult = await getNextNumFn();
          userNumber = numResult.nextNumber;
        } catch (e) {
          console.warn("Could not get next report number, using default:", e);
        }
        res = await supabase
          .from("work_reports")
          .insert({
            data: payload,
            closed: true,
            ...(userNumber !== undefined ? { user_number: userNumber } : {}),
          })
          .select("id, number, user_number")
          .single();
      } else {
        res = await supabase
          .from("work_reports")
          .update({ data: payload, closed: true, updated_at: new Date().toISOString() })
          .eq("id", id)
          .select("id, number, user_number")
          .single();
      }

      if (res.error) throw res.error;
      const savedId = res.data.id;
      if (updatedReport.cliente?.trim()) {
        syncClientCompFn({
          data: {
            clientName: updatedReport.cliente,
            reportId: savedId,
            trabajos: updatedReport.trabajos ?? [],
          },
        }).catch(() => {});
      }
      const rawSavedNum = res.data.user_number ?? res.data.number;
      const savedNum = formatReportNumber(creatorInitials, new Date(), rawSavedNum);
      toast.success(`${selectedTipo === "taller" ? "Parte de taller" : "Parte de trabajo"} Nº ${savedNum} cerrado`);
      qc.invalidateQueries({ queryKey: ["work-reports"] });
      qc.invalidateQueries({ queryKey: ["work-report", savedId] });
      if (isNew) notifyFn({ data: { event: "new_report", id: savedId } }).catch(() => {});

      // Envío automático del correo
      const isTaller = selectedTipo === "taller";
      const fixed = (fixedEmails.data ?? []).map((x: { email: string }) => x.email);
      const shouldSend = isTaller ? fixed.length > 0 : (contactEmail || fixed.length > 0);

      if (shouldSend) {
        setSending(true);
        try {
          const pdf = await buildReportPdf(updatedReport, savedNum, creatorName);
          const emailRes = await sendFn({ data: { id: savedId, pdf } });
          toast.success(`Parte enviado por correo a ${emailRes.to.join(", ")}`);
        } catch (mailErr) {
          if (isOfflineError(mailErr)) {
            saveOfflineLocal(updatedReport, true, true);
            toast.info("Parte cerrado. Sin conexión para enviar correo: se enviará automáticamente al volver internet.");
          } else {
            toast.error(mailErr instanceof Error ? `Parte cerrado, pero falló el envío: ${mailErr.message}` : "Parte cerrado, pero no se pudo enviar el correo");
          }
        } finally {
          setSending(false);
        }
      } else {
        toast.info(
          isTaller
            ? "Parte cerrado. No se envió correo porque no hay correos fijos configurados."
            : "Parte cerrado. No se envió correo porque no hay correos asociados."
        );
      }

      if (isNew) {
        navigate({ to: "/parte/$id", params: { id: savedId }, replace: true });
      }
    } catch (e) {
      if (isOfflineError(e)) {
        saveOfflineLocal(updatedReport, true, true);
        toast.success("Parte cerrado en modo offline. Se sincronizará y enviará automáticamente al tener conexión.");
      } else {
        toast.error(e instanceof Error ? e.message : "Error al guardar y cerrar");
      }
    } finally {
      setSaving(false);
    }
  }

  async function closeManually() {
    if (!r || saving || sending) return;
    setSaving(true);
    try {
      if (isOfflineId) {
        saveOfflineLocal(r, true, false);
        toast.success("Parte cerrado en modo offline. Se subirá al recuperar conexión y podrás enviarlo cuando quieras.");
        return;
      }
      const payload = r as unknown as NonNullable<Json>;
      let res;
      if (isNew) {
        let userNumber: number | undefined;
        try {
          const numResult = await getNextNumFn();
          userNumber = numResult.nextNumber;
        } catch (e) {
          console.warn("Could not get next report number, using default:", e);
        }
        res = await supabase
          .from("work_reports")
          .insert({
            data: payload,
            closed: true,
            ...(userNumber !== undefined ? { user_number: userNumber } : {}),
          })
          .select("id, number, user_number")
          .single();
      } else {
        res = await supabase
          .from("work_reports")
          .update({
            data: payload,
            closed: true,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .select("id, number, user_number")
          .single();
      }
      if (res.error) throw res.error;
      const savedId = res.data.id;
      if (r.cliente?.trim()) {
        syncClientCompFn({
          data: {
            clientName: r.cliente,
            reportId: savedId,
            trabajos: r.trabajos ?? [],
          },
        }).catch(() => {});
      }
      lastSavedJsonRef.current = JSON.stringify(r);
      qc.invalidateQueries({ queryKey: ["work-reports"] });
      qc.invalidateQueries({ queryKey: ["work-report", savedId] });
      if (isNew) {
        notifyFn({ data: { event: "new_report", id: savedId } }).catch(() => {});
        navigate({ to: "/parte/$id", params: { id: savedId }, replace: true });
      }
      toast.success(
        `${r.tipo === "taller" ? "Parte de taller" : "Parte de trabajo"} cerrado. Puedes enviarlo por correo cuando quieras.`
      );
    } catch (e) {
      if (isOfflineError(e)) {
        saveOfflineLocal(r, true, false);
        toast.success("Parte cerrado en modo offline. Se subirá al recuperar conexión y podrás enviarlo cuando quieras.");
      } else {
        toast.error(e instanceof Error ? e.message : "Error al cerrar el parte");
      }
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm("¿Eliminar este parte?")) return;
    const { error } = await supabase.from("work_reports").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["work-reports"] });
    navigate({ to: "/partes" });
  }

  const lines = (key: "trabajos" | "materialesLista", codeLabel: string) => (
    <div className="space-y-2">
      {r[key].map((l, i) => {
        const upd = (p: Partial<Linea>) => set(key, r[key].map((x, j) => (j === i ? { ...x, ...p } : x)));
        if (key === "trabajos") {
          return (
            <SmartTrabajoLine
              key={i}
              value={l.descripcion}
              onChange={(desc) => upd({ descripcion: desc })}
              onRemove={() => set(key, r[key].filter((_, j) => j !== i))}
              rules={smartCfg.rules}
              smartEnabled={smartKeywordsEnabled}
              savedComponents={clientCompFolder.data?.enabled ? clientCompFolder.data.items : []}
              disabled={locked}
            />
          );
        }
        return (
          <div key={i} className="grid grid-cols-[1fr_4.5rem_auto] gap-2 sm:grid-cols-[8rem_1fr_5rem_auto] items-start">
            <MaterialPicker value={l.codigo} placeholder={codeLabel} onChange={(v) => upd({ codigo: v })} onPick={(m) => upd({ codigo: m.codigo, descripcion: m.descripcion })} />
            <Textarea placeholder="Descripción" rows={2} value={l.descripcion} onChange={(e) => upd({ descripcion: e.target.value })} className="min-h-11" />
            <Input placeholder="Cant." value={l.cantidad} onChange={(e) => upd({ cantidad: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" className="print:hidden text-muted-foreground hover:text-destructive shrink-0" aria-label="Quitar línea" onClick={() => set(key, r[key].filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
          </div>
        );
      })}
      <Button type="button" variant="outline" size="sm" className="print:hidden" onClick={() => set(key, [...r[key], emptyLinea()])}><Plus className="h-4 w-4 mr-1" /> Añadir línea</Button>
    </div>
  );

  return (
    <main className="min-h-screen px-4 sm:px-6 md:px-8 safe-top pb-32 max-w-4xl lg:max-w-5xl w-full mx-auto">
      <header className="flex items-center justify-between py-3 print:hidden">
        <Link
          to="/partes"
          className="inline-flex items-center gap-2 rounded-xl border border-border/80 bg-card px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-foreground/90 shadow-2xs transition-all hover:bg-muted hover:border-primary/50 hover:text-primary active:scale-95"
        >
          <ArrowLeft className="h-4 w-4 text-primary" />
          <span className="hidden sm:inline">Volver a partes</span>
          <span className="sm:hidden">Partes</span>
        </Link>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {!closed && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={closeManually}
              disabled={saving || sending}
              title="Cerrar parte manualmente sin enviar todavía"
              className="rounded-xl border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 hover:border-amber-500/60 h-9 px-2.5 sm:px-3 text-xs font-semibold gap-1.5 shadow-2xs active:scale-95 transition-all cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>{saving ? "Cerrando…" : "Cerrar parte"}</span>
            </Button>
          )}
          <SettingsDropdown />
          <Button variant="outline" size="icon" onClick={downloadPdf} disabled={downloading} aria-label="Descargar PDF" title="Descargar PDF" className="rounded-xl border-border/80 bg-card h-9 w-9 shadow-2xs hover:border-primary/50 active:scale-95 transition-all"><Download className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon" onClick={handlePrint} aria-label="Imprimir o PDF" title="Imprimir" className="rounded-xl border-border/80 bg-card h-9 w-9 shadow-2xs hover:border-primary/50 active:scale-95 transition-all"><Printer className="h-4 w-4" /></Button>
          {!isNew && (!closed || me.data?.isAdmin) && <Button variant="outline" size="icon" onClick={remove} aria-label="Eliminar parte" className="rounded-xl border-border/80 bg-card h-9 w-9 shadow-2xs text-destructive hover:bg-destructive/10 hover:border-destructive/40 active:scale-95 transition-all"><Trash2 className="h-4 w-4" /></Button>}
        </div>
      </header>
      <div className="mt-2 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              {r.tipo === "taller" ? "Taller" : "Servicio asistencia técnica"}
            </p>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              {r.tipo === "taller" && <Wrench className="h-6 w-6 text-amber-500" />}
              {r.tipo === "taller" ? "Parte de taller" : "Parte de trabajo"}{" "}
              {reportNum !== null ? `Nº ${reportNum}` : "nuevo"}
            </h1>
          </div>

          {/* Pestañas para cambiar el tipo de parte */}
          {!locked ? (
            <div className="inline-flex p-1 rounded-xl bg-muted/80 border border-border print:hidden">
              <button
                type="button"
                onClick={() => set("tipo", "trabajo")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs transition-all ${
                  r.tipo !== "taller"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground font-medium"
                }`}
              >
                <FileText className="h-3.5 w-3.5 text-primary" />
                Parte de trabajo
              </button>
              <button
                type="button"
                onClick={() => set("tipo", "taller")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs transition-all ${
                  r.tipo === "taller"
                    ? "bg-background text-amber-600 dark:text-amber-400 shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground font-medium"
                }`}
              >
                <Wrench className="h-3.5 w-3.5 text-amber-500" />
                Parte de taller
              </button>
            </div>
          ) : (
            r.tipo === "taller" && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <Wrench className="h-3.5 w-3.5" /> Parte de taller
              </span>
            )
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>Creado por: <strong className="font-medium text-foreground">{creatorName || "—"}</strong></span>
          {existing.data?.created_at && (
            <span>· Fecha: {new Date(existing.data.created_at).toLocaleDateString("es-ES")}</span>
          )}
          {autoSaveStatus === "saving" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground print:hidden">
              Guardando…
            </span>
          )}
          {autoSaveStatus === "saved" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 animate-in fade-in print:hidden">
              <Check className="h-3 w-3" /> Parte guardado
            </span>
          )}
        </div>
        {closed && <p className="mt-2 text-sm text-muted-foreground">{isAdmin ? "Cerrado — como administrador puedes modificarlo." : "Cerrado — ya no se puede modificar ni borrar."}</p>}
      </div>

      <fieldset disabled={locked} className="min-w-0">
      <div className="space-y-4">
        <Section title="Datos generales">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">Cliente</span>
              <Input
                list="report-clients"
                value={r.cliente}
                onChange={(e) => {
                  const val = e.target.value;
                  const match = (allEquipment.data ?? []).find(
                    (eq) => eq.client_name.trim().toLowerCase() === val.trim().toLowerCase(),
                  );
                  setR((prev) => {
                    if (!prev) return null;
                    return {
                      ...prev,
                      cliente: val,
                      de: match?.poblacion ? match.poblacion : prev.de,
                      direccion: match?.direccion ? match.direccion : prev.direccion,
                    };
                  });
                }}
              />
              <datalist id="report-clients">{contacts.data?.map((c) => <option key={c.id} value={c.name} />)}</datalist>
              {r.cliente && (
                <span className="mt-1 block text-xs text-muted-foreground">
                  {r.tipo === "taller"
                    ? "Parte de taller: se enviará únicamente a los correos fijos"
                    : contactEmail
                    ? `Correo: ${contactEmail}`
                    : "Sin correo asociado"}
                </span>
              )}
            </label>
            <Field label="Dirección" {...f("direccion")} />
            <Field label="Población (De)" required {...f("de")} />
            <div className="space-y-1.5">
              <Field label="Técnico" required {...f("tecnico")} />
              {!locked && !(showSecondWorker || Boolean(r.tecnico2?.trim()) || (r.dias2?.length ?? 0) > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setShowSecondWorker(true);
                    if (!r.dias2?.length) set("dias2", [emptyDia()]);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer print:hidden"
                >
                  <Plus className="h-3.5 w-3.5" /> Añadir 2º trabajador
                </button>
              )}
            </div>

            {(showSecondWorker || Boolean(r.tecnico2?.trim()) || (r.dias2?.length ?? 0) > 0) && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">2º Trabajador (sin km)</span>
                  {!locked && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSecondWorker(false);
                        setR((prev) => (prev ? { ...prev, tecnico2: "", dias2: [] } : null));
                      }}
                      className="text-[11px] text-destructive hover:underline cursor-pointer print:hidden"
                    >
                      Quitar 2º trabajador
                    </button>
                  )}
                </div>
                <Input
                  placeholder="Nombre del 2º trabajador..."
                  list="report-workers"
                  value={r.tecnico2 ?? ""}
                  onChange={(e) => set("tecnico2", e.target.value)}
                  disabled={locked}
                />
                <datalist id="report-workers">
                  {workerList.map((w) => (
                    <option key={w.id} value={w.username.toUpperCase()} />
                  ))}
                </datalist>
                {workerList.length > 0 && !locked && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5 print:hidden">
                    {workerList
                      .filter((w) => w.username.trim().toLowerCase() !== r.tecnico.trim().toLowerCase())
                      .map((w) => {
                        const upperName = w.username.toUpperCase();
                        const isSel = (r.tecnico2 ?? "").trim().toUpperCase() === upperName;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => set("tecnico2", upperName)}
                            className={`px-2 py-0.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                              isSel
                                ? "bg-primary text-primary-foreground border-primary font-semibold"
                                : "bg-muted/60 text-foreground border-border hover:border-primary/50"
                            }`}
                          >
                            {upperName}
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {/* Vehículo con selector de coches y matrículas (oculto en partes de taller) */}
            {r.tipo !== "taller" && (
              <div className="space-y-1.5">
                <label className="block">
                  <span className="mb-1 flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5 text-primary" /> Vehículo (Coche y Matrícula) <span className="text-destructive font-bold">*</span>
                    </span>
                    {isAdmin && (
                      <Link
                        to="/admin"
                        className="text-[11px] text-primary hover:underline font-normal print:hidden"
                      >
                        + Gestionar vehículos
                      </Link>
                    )}
                  </span>
                  <Input
                    placeholder="Seleccionar o escribir vehículo..."
                    list="report-vehicles"
                    value={r.vehiculo}
                    onChange={(e) => set("vehiculo", e.target.value)}
                    disabled={locked}
                  />
                  <datalist id="report-vehicles">
                    {vehicles.map((v) => (
                      <option key={v.id} value={`${v.name} · ${v.matricula}`}>
                        {v.matricula} - {v.name}
                      </option>
                    ))}
                  </datalist>
                </label>

                {/* Botones de selección rápida si hay vehículos registrados */}
                {vehicles.length > 0 && !locked && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5 print:hidden">
                    {vehicles.map((v) => {
                      const label = `${v.name} · ${v.matricula}`;
                      const isSelected = r.vehiculo === label || r.vehiculo.includes(v.matricula);
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => set("vehiculo", label)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs transition-all border ${
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary font-semibold shadow-xs"
                              : "bg-muted/70 text-foreground border-border hover:border-primary/50 hover:bg-muted"
                          }`}
                        >
                          <Car className="h-3 w-3" />
                          <span>{v.name}</span>
                          <span className="font-mono font-bold text-[11px] opacity-90">({v.matricula})</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Equipos / Máquinas (permite añadir más de una máquina, modelo y nº de serie) */}
            <div className="sm:col-span-2 space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 text-primary" />
                  <span>Máquinas / Equipos ({(r.maquinas?.length || 1)})</span>
                </span>
                {!locked && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const curr = r.maquinas?.length ? r.maquinas : [{ codigoMaquina: r.codigoMaquina || "", numSerie: r.numSerie || "" }];
                      const next = [...curr, emptyMaquina()];
                      const modelos = next.map((m) => m.codigoMaquina.trim()).filter(Boolean);
                      const series = next.map((m) => m.numSerie.trim()).filter(Boolean);
                      setR((prev) => prev ? { ...prev, maquinas: next, codigoMaquina: modelos.join(", "), numSerie: series.join(", ") } : null);
                    }}
                    className="h-7 px-2.5 text-xs font-semibold rounded-lg border-primary/40 text-primary hover:bg-primary/10 gap-1 print:hidden"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Añadir máquina
                  </Button>
                )}
              </div>

              <div className="space-y-2">
                {(r.maquinas?.length ? r.maquinas : [{ codigoMaquina: r.codigoMaquina || "", numSerie: r.numSerie || "" }]).map((maq, idx, arr) => {
                  const updateAt = (patch: Partial<MaquinaItem>) => {
                    const next = arr.map((item, j) => (j === idx ? { ...item, ...patch } : item));
                    const modelos = next.map((m) => m.codigoMaquina.trim()).filter(Boolean);
                    const series = next.map((m) => m.numSerie.trim()).filter(Boolean);
                    setR((prev) => prev ? { ...prev, maquinas: next, codigoMaquina: modelos.join(", "), numSerie: series.join(", ") } : null);
                  };
                  const removeAt = () => {
                    const next = arr.filter((_, j) => j !== idx);
                    const safeNext = next.length > 0 ? next : [emptyMaquina()];
                    const modelos = safeNext.map((m) => m.codigoMaquina.trim()).filter(Boolean);
                    const series = safeNext.map((m) => m.numSerie.trim()).filter(Boolean);
                    setR((prev) => prev ? { ...prev, maquinas: safeNext, codigoMaquina: modelos.join(", "), numSerie: series.join(", ") } : null);
                  };

                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end rounded-xl border border-border/70 bg-muted/20 p-2.5"
                    >
                      <Field
                        label={arr.length > 1 ? `Modelo / Código máquina #${idx + 1}` : "Modelo / Código máquina"}
                        value={maq.codigoMaquina}
                        onChange={(v) => updateAt({ codigoMaquina: v })}
                      />
                      <Field
                        label={arr.length > 1 ? `Nº serie #${idx + 1}` : "Nº serie"}
                        value={maq.numSerie}
                        onChange={(v) => updateAt({ numSerie: v })}
                      />
                      {arr.length > 1 && !locked && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={removeAt}
                          aria-label={`Quitar máquina ${idx + 1}`}
                          title="Quitar máquina"
                          className="h-9 w-9 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 print:hidden"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Machine quick-pick: shown when there are registered machines for the selected client */}
          {clientEquipment.length > 0 && (
            <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2 print:hidden">
              <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5" /> Máquinas de {r.cliente} — pulsa para añadir modelo, nº serie y dirección:
              </p>
              <div className="flex flex-wrap gap-2">
                {clientEquipment.map((eq) => {
                  const modeloEq = eq.modelo || eq.tipo_maquina;
                  const currList = r.maquinas?.length ? r.maquinas : [{ codigoMaquina: r.codigoMaquina || "", numSerie: r.numSerie || "" }];
                  const alreadyAdded = currList.some(
                    (m) => m.codigoMaquina.trim() === modeloEq.trim() && m.numSerie.trim() === (eq.num_serie || "").trim()
                  );
                  return (
                    <button
                      key={eq.id}
                      type="button"
                      onClick={() => {
                        setR((prev) => {
                          if (!prev) return null;
                          const curr = prev.maquinas?.length
                            ? [...prev.maquinas]
                            : [{ codigoMaquina: prev.codigoMaquina || "", numSerie: prev.numSerie || "" }];

                          const exists = curr.some(
                            (m) => m.codigoMaquina.trim() === modeloEq.trim() && m.numSerie.trim() === (eq.num_serie || "").trim()
                          );
                          if (exists) {
                            toast.info(`"${modeloEq}" ya está añadida en este parte`);
                            return prev;
                          }

                          const emptyIdx = curr.findIndex((m) => !m.codigoMaquina.trim() && !m.numSerie.trim());
                          if (emptyIdx !== -1) {
                            curr[emptyIdx] = { codigoMaquina: modeloEq, numSerie: eq.num_serie };
                          } else {
                            curr.push({ codigoMaquina: modeloEq, numSerie: eq.num_serie });
                          }

                          const modelos = curr.map((m) => m.codigoMaquina.trim()).filter(Boolean);
                          const series = curr.map((m) => m.numSerie.trim()).filter(Boolean);

                          toast.success(`Máquina "${modeloEq}" añadida`);
                          return {
                            ...prev,
                            maquinas: curr,
                            codigoMaquina: modelos.join(", "),
                            numSerie: series.join(", "),
                            de: prev.de || eq.poblacion || "",
                            direccion: prev.direccion || eq.direccion || "",
                          };
                        });
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-left text-sm transition-colors ${
                        alreadyAdded
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-primary/30 bg-background hover:bg-primary/10 hover:border-primary"
                      }`}
                    >
                      <span className="font-medium">{eq.tipo_maquina}</span>
                      {eq.modelo && <span className="ml-1.5 font-semibold text-primary">· {eq.modelo}</span>}
                      <span className="ml-1.5 font-mono text-xs text-muted-foreground">· Nº {eq.num_serie}</span>
                    </button>
                  );
                })}
              </div>
              {/* Show address if available */}
              {(clientEquipment[0]?.direccion || clientEquipment[0]?.poblacion) && (
                <p className="text-xs text-muted-foreground">
                  📍 {[clientEquipment[0].direccion, clientEquipment[0].poblacion].filter(Boolean).join(", ")}
                </p>
              )}
            </div>
          )}
        </Section>

        <Section title="Horas de trabajo">
          <div className="space-y-4">
            <WorkTimeTracker
              dias={r.dias}
              onChange={(dias) => set("dias", dias)}
              disabled={locked}
              {...(r.tipo ? { tipo: r.tipo } : {})}
              {...(showSecondWorker || Boolean(r.tecnico2?.trim()) || (r.dias2?.length ?? 0) > 0
                ? { titleLabel: `Horas de ${r.tecnico || "1º Trabajador"}` }
                : {})}
            />

            {(showSecondWorker || Boolean(r.tecnico2?.trim()) || (r.dias2?.length ?? 0) > 0) && (
              <WorkTimeTracker
                dias={r.dias2 && r.dias2.length > 0 ? r.dias2 : [emptyDia()]}
                onChange={(dias2) => set("dias2", dias2)}
                disabled={locked}
                {...(r.tipo ? { tipo: r.tipo } : {})}
                hideKm={true}
                titleLabel={`Horas de ${r.tecnico2?.trim() || "2º Trabajador"} (sin km)`}
              />
            )}
              <div aria-label="Resumen de horas por trabajador" className="border-t border-border pt-4">
                <h3 className="mb-3 text-sm font-semibold">Resumen de horas</h3>
                <div className="space-y-3 text-sm">
                  {workerHours.workers.map((worker, index) => (
                    <div key={index}>
                      <h4 className="mb-2 break-words font-medium">{worker.name}</h4>
                      <dl className="grid grid-cols-3 gap-2">
                        <div><dt className="text-xs text-muted-foreground">Trabajo</dt><dd className="font-medium tabular-nums">{worker.formatted}</dd></div>
                        <div><dt className="text-xs text-muted-foreground">Desplazamiento</dt><dd className="font-medium tabular-nums">{worker.formattedTravel}</dd></div>
                        <div><dt className="text-xs text-muted-foreground">Total de horas</dt><dd className="font-semibold tabular-nums">{worker.formattedHours}</dd></div>
                      </dl>
                    </div>
                  ))}
                  <div className="border-t border-border pt-3">
                    <h4 className="mb-2 font-semibold">{workerHours.hasSecondWorker ? "Total de ambos trabajadores" : "Total del parte"}</h4>
                    <dl className="grid grid-cols-3 gap-2">
                      <div><dt className="text-xs text-muted-foreground">Trabajo</dt><dd className="font-semibold tabular-nums">{workerHours.formattedTotal}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Desplazamiento</dt><dd className="font-semibold tabular-nums">{workerHours.formattedTravelTotal}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Total de horas</dt><dd className="font-semibold text-primary tabular-nums">{workerHours.formattedHoursTotal}</dd></div>
                    </dl>
                  </div>
                </div>
              </div>
          </div>
        </Section>

        <Section title="Trabajo realizado">{lines("trabajos", "Código (ej. MONTAJES)")}</Section>
        <Section title="Material utilizado">{lines("materialesLista", "Referencia")}</Section>

        <Section title="Fotografías de la avería y reparación">
          <ReportPhotos
            fotos={r.fotos ?? []}
            onChange={(fotos) => set("fotos", fotos)}
            disabled={locked}
          />
        </Section>

        <Section title="Dietas y Pernoctas">
          <DietasGastosSelector
            {...(r.dietas ? { dietas: r.dietas } : {})}
            onChange={(dietas) => set("dietas", dietas)}
            disabled={locked}
          />
        </Section>

        <Section title="Cierre">
          <Field label="Solicitado por" {...f("solicitadoPor")} />
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Observaciones (dietas, pernoctas…)</span>
            <Textarea rows={3} value={r.observaciones} onChange={(e) => set("observaciones", e.target.value)} />
          </label>
        </Section>

        <Section title="Firma del cliente">
          <Field label="Nombre de quien firma" {...f("firmaNombre")} />
          <SignaturePad value={r.firma} onChange={(v) => set("firma", v)} disabled={locked} />
        </Section>
      </div>
      </fieldset>

      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-background/95 backdrop-blur px-4 sm:px-6 md:px-8 py-3 safe-bottom print:hidden">
        <div className="mx-auto max-w-4xl lg:max-w-5xl">
          {closed ? (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={sendEmail} disabled={sending}>
                  <Mail className="h-4 w-4 mr-1.5" /> {sending ? "Enviando…" : "Enviar por correo"}
                </Button>
                {isAdmin ? (
                  <Button className="flex-1 font-semibold" onClick={handleStartClose} disabled={saving || sending}>
                    <Send className="h-4 w-4 mr-1.5" />
                    {saving ? "Guardando…" : sending ? "Enviando…" : "Guardar y reenviar"}
                  </Button>
                ) : existing.data?.edit_requested ? (
                  <Button variant="outline" className="flex-1 text-xs sm:text-sm" disabled>
                    <Clock className="h-4 w-4 mr-1.5" /> Modificación solicitada
                  </Button>
                ) : (
                  <Button variant="outline" className="flex-1 text-xs sm:text-sm font-medium" onClick={requestEdit}>
                    Pedir modificar el parte
                  </Button>
                )}
              </div>
              {isAdmin && (
                <Button variant="outline" className="w-full font-medium" onClick={saveDraft} disabled={saving || sending}>
                  <Save className="h-4 w-4 mr-1.5" />
                  {saving ? "Guardando…" : "Guardar cambios sin enviar"}
                </Button>
              )}
            </div>
          ) : (
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 font-medium" onClick={saveDraft} disabled={saving || sending}>
                <Save className="h-4 w-4 mr-1.5" />
                {saving ? "Guardando…" : "Guardar sin enviar"}
              </Button>
              <Button className="flex-1 font-semibold" onClick={handleStartClose} disabled={saving || sending}>
                <Send className="h-4 w-4 mr-1.5" />
                {saving ? "Cerrando parte…" : sending ? "Enviando correo…" : "Cerrar y enviar"}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Ventana modal de confirmación de tipo de parte al cerrar */}
      <Dialog open={closingConfirmOpen} onOpenChange={setClosingConfirmOpen}>
        <DialogContent className="max-w-md p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">
              ¿Qué tipo de parte deseas enviar y cerrar?
            </DialogTitle>
          </DialogHeader>

          <p className="text-sm text-muted-foreground mt-1">
            Selecciona el tipo de parte para registrarlo y enviarlo a los destinatarios correspondientes:
          </p>

          <div className="grid grid-cols-1 gap-3 my-4">
            {/* Opción 1: Parte de trabajo */}
            <button
              type="button"
              disabled={saving || sending}
              onClick={() => executeSaveAndClose("trabajo")}
              className="flex items-start gap-3.5 p-3.5 rounded-xl border-2 border-primary/30 hover:border-primary bg-primary/5 hover:bg-primary/10 text-left transition-all group"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold shadow-xs">
                <FileText className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">
                    Parte de trabajo
                  </span>
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-primary/20 text-primary">
                    Cliente + Fijos
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Se enviará al correo del cliente ({contactEmail || "sin correo asociado"}) y a los correos fijos.
                </p>
              </div>
            </button>

            {/* Opción 2: Parte de taller */}
            <button
              type="button"
              disabled={saving || sending}
              onClick={() => executeSaveAndClose("taller")}
              className="flex items-start gap-3.5 p-3.5 rounded-xl border-2 border-amber-500/30 hover:border-amber-500 bg-amber-500/5 hover:bg-amber-500/10 text-left transition-all group"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white font-bold shadow-xs">
                <Wrench className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm text-foreground group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                    Parte de taller
                  </span>
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400">
                    Solo Fijos
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  <strong>NO</strong> se enviará al cliente. Se enviará únicamente a los correos fijos de la empresa.
                </p>
              </div>
            </button>
          </div>

          <DialogFooter className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setClosingConfirmOpen(false)}
              disabled={saving || sending}
            >
              Cancelar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
