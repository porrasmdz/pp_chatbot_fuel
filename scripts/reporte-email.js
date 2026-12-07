import { basename } from "node:path";
import nodemailer from "nodemailer";

const TIPOS = new Set(["diario", "semanal", "mensual"]);
const CORREO = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function fechaCorta(fecha) {
  return `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;
}

export function prepararCorreoReporte({ tipoReporte, periodo, rutaSalida, remitente, destinatario }) {
  if (!TIPOS.has(tipoReporte) || !periodo?.inicio || !periodo?.fin || !rutaSalida) {
    throw new Error("Faltan datos para preparar el correo del reporte");
  }
  const fechas = periodo.inicio === periodo.fin
    ? fechaCorta(periodo.inicio)
    : `${fechaCorta(periodo.inicio)} al ${fechaCorta(periodo.fin)}`;
  return {
    from: remitente,
    to: destinatario,
    subject: `Global Crops | Reporte ${tipoReporte} de incidencias | ${fechas}`,
    text: `Se adjunta el reporte ${tipoReporte} de incidencias correspondiente al período ${fechas}.\n\nEste mensaje fue generado automáticamente por Global Crops.`,
    attachments: [{ filename: basename(rutaSalida), path: rutaSalida, contentType: "application/pdf" }],
  };
}

/** Envía únicamente un PDF ya guardado; el transporte se puede sustituir en pruebas. */
export async function enviarReportePorCorreo({ tipoReporte, periodo, rutaSalida,
  env = process.env, transporte }) {
  const remitente = env.REPORT_EMAIL_SENDER?.trim();
  const destinatario = env.REPORT_EMAIL_RECIPIENT?.trim();
  const clave = env.REPORT_EMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!CORREO.test(remitente ?? "") || !CORREO.test(destinatario ?? "") || !clave) {
    throw new Error("Configura REPORT_EMAIL_SENDER, REPORT_EMAIL_APP_PASSWORD y REPORT_EMAIL_RECIPIENT en .env");
  }
  const cliente = transporte ?? nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: remitente, pass: clave },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
  const mensaje = prepararCorreoReporte({ tipoReporte, periodo, rutaSalida, remitente, destinatario });
  const resultado = await cliente.sendMail(mensaje);
  if (!resultado.accepted?.some((correo) => correo.toLowerCase() === destinatario.toLowerCase())) {
    throw new Error("El servidor de correo no confirmó la aceptación del destinatario");
  }
  return { destinatario, messageId: resultado.messageId ?? null };
}
