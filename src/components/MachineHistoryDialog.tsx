import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  History,
  FileDown,
  Calendar,
  Clock,
  CheckCircle2,
  User,
  Wrench,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getMachineSignedHistoryServer } from "@/lib/reports.functions";
import { downloadReportPdf } from "@/lib/report-pdf";
import { formatReportNumber, useWorkerInitials } from "@/lib/worker-initials";

interface MachineHistoryDialogProps {
  machine: { id: string; name: string } | null;
  onClose: () => void;
}

export function MachineHistoryDialog({ machine, onClose }: MachineHistoryDialogProps) {
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const fetchHistory = useServerFn(getMachineSignedHistoryServer);
  const { getInitials } = useWorkerInitials();

  const history = useQuery({
    queryKey: ["machine-signed-history", machine?.id, selectedYear],
    enabled: !!machine?.id,
    queryFn: () =>
      fetchHistory({
        data: { machineId: machine!.id, year: selectedYear },
      }),
  });

  const handleDownloadPdf = async (rep: NonNullable<typeof history.data>["reports"][number]) => {
    setDownloadingId(rep.id);
    try {
      const initials = getInitials(rep.user_id, rep.tecnico);
      const formattedNum = formatReportNumber(initials, rep.created_at, rep.displayNumber);
      const displayLabel = formattedNum || String(rep.displayNumber);
      toast.info(`Generando PDF oficial del Parte Nº ${displayLabel}…`);
      await downloadReportPdf(rep.data, formattedNum || rep.displayNumber, rep.tecnico);
      toast.success(`PDF del Parte Nº ${displayLabel} descargado`);
    } catch (err: any) {
      toast.error(err?.message || "No se pudo generar el documento PDF");
    } finally {
      setDownloadingId(null);
    }
  };

  const reports = history.data?.reports ?? [];
  const availableYears = history.data?.availableYears ?? [selectedYear];

  return (
    <Dialog open={!!machine} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden rounded-2xl">
        <DialogHeader className="p-5 pb-3 border-b border-border/70 bg-card">
          <div className="flex items-start justify-between gap-3 pr-6">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                <History className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold text-foreground truncate">
                  Historial de partes · {machine?.name}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Intervenciones firmadas realizadas durante el año {selectedYear}
                </DialogDescription>
              </div>
            </div>
          </div>

          {/* Selector de año y resumen */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {availableYears.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                    yr === selectedYear
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-muted/50 text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>

            {!history.isLoading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline" className="font-semibold bg-primary/5 text-primary border-primary/25">
                  {reports.length} {reports.length === 1 ? "intervención" : "intervenciones"}
                </Badge>
                <Badge variant="outline" className="font-semibold">
                  <Clock className="h-3 w-3 mr-1 text-primary" />
                  {history.data?.totalHoursFormatted || "0 h"}
                </Badge>
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-muted/20">
          {history.isLoading && (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="text-sm">Cargando intervenciones firmadas…</p>
            </div>
          )}

          {!history.isLoading && history.data && !history.data.authorized && (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              No tienes permiso para consultar el historial de partes de esta máquina.
            </div>
          )}

          {!history.isLoading && history.data?.authorized && reports.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-1.5">
              <History className="h-8 w-8 mx-auto text-muted-foreground/50" />
              <p className="text-sm font-semibold text-foreground">
                Sin intervenciones firmadas en {selectedYear}
              </p>
              <p className="text-xs text-muted-foreground">
                Cuando se cierre y firme un parte de trabajo para esta máquina, aparecerá aquí automáticamente.
              </p>
            </div>
          )}

          {!history.isLoading &&
            reports.map((rep) => {
              const initials = getInitials(rep.user_id, rep.tecnico);
              const formattedNum = formatReportNumber(initials, rep.created_at, rep.displayNumber);
              const dateStr = new Date(rep.created_at).toLocaleDateString("es-ES", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              });

              return (
                <div
                  key={rep.id}
                  className="rounded-xl border border-border bg-card p-3.5 sm:p-4 shadow-2xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">
                        Parte Nº {formattedNum || rep.displayNumber}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Calendar className="h-3.5 w-3.5 text-primary" />
                        {dateStr}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5 text-primary" />
                        {rep.totalHoursFormatted}
                      </span>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={downloadingId === rep.id}
                      onClick={() => handleDownloadPdf(rep)}
                      className="h-8 rounded-lg px-2.5 text-xs font-semibold gap-1.5 hover:border-primary/50 hover:text-primary cursor-pointer"
                    >
                      {downloadingId === rep.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileDown className="h-3.5 w-3.5 text-primary" />
                      )}
                      <span>PDF</span>
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3.5 w-3.5" />
                      Técnico: <strong className="text-foreground">{rep.tecnico}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Firmado{rep.signerName ? ` por ${rep.signerName}` : ""}
                    </span>
                  </div>

                  {rep.trabajosList.length > 0 && (
                    <div className="rounded-lg bg-muted/40 p-2.5 space-y-1 border border-border/60">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                        <Wrench className="h-3 w-3 text-primary" /> Trabajos realizados
                      </p>
                      <ul className="space-y-0.5 text-xs text-foreground">
                        {rep.trabajosList.map((t, idx) => (
                          <li key={idx} className="leading-snug">
                            • {t.descripcion}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
