import { createFileRoute } from "@tanstack/react-router";
import { dispatchDueReportRemindersPush } from "@/lib/report-reminders.server";

async function handleCheck() {
  try {
    const res = await dispatchDueReportRemindersPush();
    return Response.json(
      { ok: true, ...res },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    console.error("Error in check-report-reminders:", err);
    return Response.json(
      { ok: false, error: err?.message || "Internal error" },
      { status: 500 }
    );
  }
}

export const Route = createFileRoute("/api/public/check-report-reminders")({
  server: {
    handlers: {
      GET: handleCheck,
      POST: handleCheck,
    },
  },
});
