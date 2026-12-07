import assert from "node:assert/strict";
import { test } from "node:test";
import { enviarReportePorCorreo, prepararCorreoReporte } from "../scripts/reporte-email.js";

const periodo = { inicio: "2026-11-09", fin: "2026-11-15" };
const env = { REPORT_EMAIL_SENDER: "bot@gmail.com", REPORT_EMAIL_APP_PASSWORD: "abcd efgh ijkl mnop",
  REPORT_EMAIL_RECIPIENT: "destino@example.com" };

test("prepara asunto, cuerpo y adjunto PDF para cada período", () => {
  const diario = prepararCorreoReporte({ tipoReporte: "diario",
    periodo: { inicio: "2026-11-13", fin: "2026-11-13" },
    rutaSalida: "C:/output/reporte-diario.pdf", remitente: env.REPORT_EMAIL_SENDER,
    destinatario: env.REPORT_EMAIL_RECIPIENT });
  assert.match(diario.subject, /diario.*13\/11\/2026/);
  assert.match(diario.text, /13\/11\/2026/);
  assert.deepEqual(diario.attachments, [{ filename: "reporte-diario.pdf",
    path: "C:/output/reporte-diario.pdf", contentType: "application/pdf" }]);
  const semanal = prepararCorreoReporte({ tipoReporte: "semanal", periodo,
    rutaSalida: "reporte.pdf", remitente: env.REPORT_EMAIL_SENDER,
    destinatario: env.REPORT_EMAIL_RECIPIENT });
  assert.match(semanal.subject, /09\/11\/2026 al 15\/11\/2026/);
  const mensual = prepararCorreoReporte({ tipoReporte: "mensual",
    periodo: { inicio: "2026-11-01", fin: "2026-11-30" },
    rutaSalida: "reporte.pdf", remitente: env.REPORT_EMAIL_SENDER,
    destinatario: env.REPORT_EMAIL_RECIPIENT });
  assert.match(mensual.subject, /01\/11\/2026 al 30\/11\/2026/);
});

test("envía un único correo y exige aceptación del destinatario", async () => {
  const mensajes = [];
  const transporte = { sendMail: async (mensaje) => {
    mensajes.push(mensaje);
    return { accepted: [env.REPORT_EMAIL_RECIPIENT], messageId: "simulado" };
  } };
  const resultado = await enviarReportePorCorreo({ tipoReporte: "semanal", periodo,
    rutaSalida: "reporte.pdf", env, transporte });
  assert.equal(resultado.destinatario, env.REPORT_EMAIL_RECIPIENT);
  assert.equal(mensajes.length, 1);
  await assert.rejects(enviarReportePorCorreo({ tipoReporte: "semanal", periodo,
    rutaSalida: "reporte.pdf", env, transporte: { sendMail: async () => ({ accepted: [] }) } }),
  /no confirmó/);
  await assert.rejects(enviarReportePorCorreo({ tipoReporte: "semanal", periodo,
    rutaSalida: "reporte.pdf", env: {}, transporte }), /Configura REPORT_EMAIL/);
});
