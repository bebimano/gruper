import type { WorkReport } from "@/lib/work-report";
import { calculateDailyWorkerHours, calculateWorkerHours } from "@/lib/time-calculator";

function Hours({ work, travel, total }: { work: string; travel: string; total: string }) {
  return (
    <dl className="grid grid-cols-3 gap-3 text-sm">
      <div><dt className="break-words text-xs text-muted-foreground">Trabajo</dt><dd className="font-semibold tabular-nums">{work}</dd></div>
      <div><dt className="break-words text-xs text-muted-foreground">Desplazamiento</dt><dd className="font-semibold tabular-nums">{travel}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Total de horas</dt><dd className="font-bold text-primary tabular-nums">{total}</dd></div>
    </dl>
  );
}

export function ReportHoursSummary({ report }: { report: WorkReport }) {
  const totals = calculateWorkerHours(report);
  const days = calculateDailyWorkerHours(report);
  return (
    <div aria-label="Resumen de horas por trabajador" className="space-y-5 border-t border-border pt-4">
      <div className="border-b border-border pb-4">
        <h3 className="mb-3 text-base font-semibold">Total del parte{totals.hasSecondWorker ? " · Ambos trabajadores" : ""}</h3>
        <Hours work={totals.formattedTotal} travel={totals.formattedTravelTotal} total={totals.formattedHoursTotal} />
      </div>
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Totales por trabajador</h3>
        {totals.workers.map((worker, index) => (
          <div key={index}>
            <h4 className="mb-2 break-words text-sm font-medium">{worker.name}</h4>
            <Hours work={worker.formatted} travel={worker.formattedTravel} total={worker.formattedHours} />
          </div>
        ))}
      </div>
      {days.length > 0 && (
        <div aria-label="Desglose de horas por días" className="space-y-4 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">Desglose por días</h3>
          {days.map((day) => (
            <section key={day.key} aria-label={`Horas del ${day.label}`} className="space-y-3 border-b border-border pb-4 last:border-b-0">
              <h4 className="text-sm font-semibold">{day.label}</h4>
              {day.workers.map((worker, index) => (
                <div key={index}>
                  <p className="mb-2 break-words text-sm">{worker.name}</p>
                  <Hours work={worker.formatted} travel={worker.formattedTravel} total={worker.formattedHours} />
                </div>
              ))}
              <div className="border-l-2 border-primary pl-3">
                <p className="mb-2 text-sm font-semibold">Total del día</p>
                <Hours work={day.formattedTotal} travel={day.formattedTravelTotal} total={day.formattedHoursTotal} />
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}