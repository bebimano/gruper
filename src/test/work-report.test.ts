import { describe, expect, it } from "vitest";
import { normalizeReport } from "@/lib/work-report";
import { calculateWorkerHours } from "@/lib/time-calculator";
import { emptyDia, emptyReport } from "@/lib/work-report";

describe("Work report normalization", () => {
  it("provides an empty machine for reports without machine data", () => {
    expect(normalizeReport({}).maquinas).toEqual([
      { codigoMaquina: "", numSerie: "" },
    ]);
  });

  it("preserves legacy machine details when no machine list exists", () => {
    expect(normalizeReport({ codigoMaquina: "OS-01", numSerie: "12345" }).maquinas).toEqual([
      { codigoMaquina: "OS-01", numSerie: "12345" },
    ]);
  });
});

describe("Hours for two workers on the same report", () => {
  it("totals the screenshot's one hour for Bebi and two hours for Mohamed as three hours", () => {
    const report = emptyReport("BEBI");
    report.tecnico2 = "MOHAMED";
    report.dias = [{ ...emptyDia(), idaDe: "16:13", idaA: "20:13", vueltaDe: "21:13", vueltaA: "23:13" }];
    report.dias2 = [{ ...emptyDia(), idaDe: "16:14", idaA: "20:14", vueltaDe: "22:14", vueltaA: "23:14" }];
    const result = calculateWorkerHours(report);
    expect(result.workers.map((worker) => worker.minutes)).toEqual([60, 120]);
    expect(result.totalWorkMinutes).toBe(180);
    expect(result.formattedTotal).toBe("3 h");
  });
  it("shows each worker's own hours across their days", () => {
    const report = emptyReport("Bebi");
    report.tecnico2 = "Ana";
    report.dias = [
      { ...emptyDia(), idaA: "08:00", vueltaDe: "10:30" },
      { ...emptyDia(), mananaDe: "09:00", mananaA: "10:00" },
    ];
    report.dias2 = [{ ...emptyDia(), mananaDe: "09:00", mananaA: "10:00", tardeDe: "15:00", tardeA: "16:15" }];
    expect(calculateWorkerHours(report).workers).toMatchObject([
      { name: "Bebi", minutes: 210, formatted: "3 h 30 min" },
      { name: "Ana", minutes: 135, formatted: "2 h 15 min" },
    ]);
  });

  it("adds each worker's travel hours from the screenshot without altering labor", () => {
    const report = emptyReport("BEBI");
    report.tecnico2 = "MOHAMED";
    report.dias = [{ ...emptyDia(), idaDe: "16:13", idaA: "20:13", vueltaDe: "21:13", vueltaA: "23:13" }];
    report.dias2 = [{ ...emptyDia(), idaDe: "16:14", idaA: "20:14", vueltaDe: "22:14", vueltaA: "23:14" }];
    const result = calculateWorkerHours(report);
    expect(result.workers.map((worker) => worker.travelMinutes)).toEqual([360, 300]);
    expect(result.totalTravelMinutes).toBe(660);
    expect(result.formattedTravelTotal).toBe("11 h");
    expect(result.totalWorkMinutes).toBe(180);
  });

  it("shows total hours as work plus travel individually and for both workers", () => {
    const report = emptyReport("BEBI");
    report.tecnico2 = "MOHAMED";
    report.dias = [{ ...emptyDia(), idaDe: "16:13", idaA: "20:13", vueltaDe: "21:13", vueltaA: "23:13" }];
    report.dias2 = [{ ...emptyDia(), idaDe: "16:14", idaA: "20:14", vueltaDe: "22:14", vueltaA: "23:14" }];
    const result = calculateWorkerHours(report);
    expect(result.workers.map((worker) => worker.totalMinutes)).toEqual([420, 420]);
    expect(result.workers.map((worker) => worker.formattedHours)).toEqual(["7 h", "7 h"]);
    expect(result.totalMinutes).toBe(840);
    expect(result.formattedHoursTotal).toBe("14 h");
  });

  it("adds both workers' labor hours, even when simultaneous, without including travel", () => {
    const report = emptyReport("Bebi");
    report.tecnico2 = "Ana";
    report.dias = [{ ...emptyDia(), idaDe: "07:00", idaA: "08:00", vueltaDe: "12:00", vueltaA: "13:00" }];
    report.dias2 = [{ ...emptyDia(), idaDe: "07:30", idaA: "08:00", vueltaDe: "12:00", vueltaA: "13:00" }];
    const result = calculateWorkerHours(report);
    expect(result.totalWorkMinutes).toBe(480);
    expect(result.formattedTotal).toBe("8 h");
  });

  it("keeps a second worker with no hours at zero, and handles reports with only one worker", () => {
    const report = emptyReport("Bebi");
    report.dias = [{ ...emptyDia(), idaA: "22:00", vueltaDe: "01:00" }];
    expect(calculateWorkerHours(report).hasSecondWorker).toBe(false);
    report.tecnico2 = "Ana";
    expect(calculateWorkerHours(report).workers[1]?.minutes).toBe(0);
    expect(calculateWorkerHours(report).formattedTotal).toBe("3 h");
  });
});