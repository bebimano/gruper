# Preview compilation
- [x] Correct existing type errors and verify the preview and relevant tests.

# Navigation performance
- [x] Reuse recent data and weather readings; load admin tools only when opened.
- [x] Verify cache invalidation tests and signed-in navigation (temporary test user; desktop/mobile; no duplicate profile requests on return).

# Contact form
- [x] Add contact button, form, and private stored messages in Administration.
- [x] Verify submission and validation, then remove the test submission.
- [ ] Send notifications to mbebi@gruper.es (blocked: sender domain must be configured and verified).
# Work reports
- [x] Show prominent combined work, travel and overall totals plus daily breakdown per worker in the form and PDF; verified eleven tests, signed-in desktop/mobile and downloaded PDF (9 h work + 6 h travel = 15 h; daily totals 8 h and 7 h). Removed temporary test report and profile.
- [x] Show individual and combined work, travel and total hours in the report and PDF; verified eight tests, signed-in desktop/mobile form and downloaded PDF (3 h work + 11 h travel = 14 h total).
- [x] Correct the PDF's main labor total to include both workers; verified six tests and signed-in PDF download showing Bebi 1 h, Mohamed 2 h and total 3 h.
- [x] Show each worker's labor hours and the combined total in the report and PDF; verified five tests, signed-in desktop/mobile form and downloaded PDF (3 h 30 min + 2 h 15 min = 5 h 45 min).
- [ ] Restore the visible reports list and verify it with a signed-in admin.
- [ ] Verify opening an existing report and creating a new report end to end.
- [ ] Remove redundant report-loading work and verify faster navigation.
- [x] Client name → email directory; "Enviar por correo" opens the mail app with the report.
- [x] Automatic email sending with PDF via linked Gmail.
- [x] Admin can edit closed reports; workers can request one edit if admin allows it.

# Presentation video
- [ ] Pending: user to choose style (paused by user's new request).

# Admin tools
- [x] In-app machine viewer (native), access assignment per machine, opens log, connection indicator.
- [x] Fixed report emails, reports grouped by user, admin popup on new report.

# Avisos y trabajos
- [x] Admin "Avisos" tab: enable per event (parte nuevo, nuevo trabajo, cambio de estado) and choose recipients.
- [x] Trabajos: admin creates/assigns jobs; worker sets status + note.
- [ ] Phone notifications with app closed (blocked: Firebase project + service account key, google-services.json / APNs key).

# Machine telemetry
- [ ] Add independent per-user machine data permissions and MQTT topic mapping.
- [ ] Add authenticated ingestion and restricted readings screen.
- [ ] Verify granted/revoked access and receipt through the app.
- [ ] Activate production EMQX delivery (requires publishing and adding the generated machine key in EMQX).
