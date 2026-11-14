import assert from "node:assert/strict";
import { test } from "node:test";
import { jsPDF } from "jspdf";
import { CalendarioAgendaPDF, type DatosCalendarioAgenda } from "../src/calendario-agenda-pdf.ts";
import { calendarioAgendaNoviembre2026 } from "./fixtures/calendario-agenda-noviembre-2026.mjs";

test("fixture mensual incluye 30 días y los seis repostajes pedidos", () => {
  const calendario = calendarioAgendaNoviembre2026;
  assert.equal(calendario.dias.length, 30);
  assert.deepEqual(calendario.dias.map((dia) => dia.numeroDia), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(calendario.dias.reduce((total, dia) => total + dia.eventos.length, 0), 6);
  assert.equal(calendario.dias[12].eventos.length, 1);
  assert.deepEqual(calendario.dias[12].eventos[0].tiposAlerta,
    ["REPOSTAJE_VIERNES", "PICO_RECARGA"]);
  assert.equal(calendario.dias[15].eventos.length, 2);
  assert.equal(calendario.dias[15].eventos[0].hora, "15:00"); // Comprueba que el renderer ordene sin mutar.
});

test("dibuja los 30 días, marca las alertas y ordena eventos sin modificar datos", () => {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const textos: Array<{ texto: string; fuente: number; x: number; y: number; pagina: number }> = [];
  const circulos: number[] = [];
  const textoOriginal = doc.text.bind(doc);
  const circuloOriginal = doc.circle.bind(doc);
  doc.text = ((texto: string | string[], ...args: Parameters<typeof doc.text> extends [any, ...infer R] ? R : never) => {
    textos.push({ texto: Array.isArray(texto) ? texto.join(" ") : texto, fuente: doc.getFontSize(),
      x: Number(args[0]), y: Number(args[1]), pagina: doc.getNumberOfPages() });
    return textoOriginal(texto as string, ...(args as [number, number]));
  }) as typeof doc.text;
  doc.circle = ((x: number, y: number, radio: number, style?: string) => {
    circulos.push(radio);
    return circuloOriginal(x, y, radio, style);
  }) as typeof doc.circle;
  const datos = structuredClone(calendarioAgendaNoviembre2026) as DatosCalendarioAgenda;
  const original = structuredClone(datos);
  const resultado = CalendarioAgendaPDF.render(doc, {
    calendario: datos, startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
  });
  assert.ok(resultado.paginasAgregadas >= 2);
  assert.deepEqual(datos, original);
  const cabeceras = textos.filter((item) => item.fuente === 15 && /^\d+$/.test(item.texto))
    .map((item) => Number(item.texto));
  assert.deepEqual(cabeceras, Array.from({ length: 30 }, (_, i) => i + 1));
  const [uno, dos, tres, cuatro] = textos.filter((item) => item.fuente === 15 && /^[1-4]$/.test(item.texto));
  assert.equal(uno.pagina, dos.pagina);
  assert.equal(uno.y, dos.y);
  assert.ok(uno.x < dos.x);
  assert.equal(tres.pagina, cuatro.pagina);
  assert.equal(tres.y, cuatro.y);
  assert.ok(tres.y > uno.y);
  const fuenteMini = 8 * 178 / 112;
  const unoMini = textos.find((item) => item.texto === "1" && Math.abs(item.fuente - fuenteMini) < 0.01);
  const ochoMini = textos.find((item) => item.texto === "8" && Math.abs(item.fuente - fuenteMini) < 0.01);
  assert.ok(unoMini && ochoMini);
  assert.ok(Math.abs(ochoMini.y - unoMini.y - 7 * 178 / 112) < 0.01);
  assert.equal(circulos.filter((radio) => Math.abs(radio - 0.55 * 178 / 112) < 0.001).length, 5);
  assert.equal(textos.filter((item) => item.texto.includes("Pico de recarga")).length, 1);
  const ocho = textos.findIndex((item) => item.texto.includes("08:00"));
  const quince = textos.findIndex((item) => item.texto.includes("15:00"));
  assert.ok(ocho >= 0 && quince > ocho);
  assert.ok(textos.some((item) => item.texto.includes("TEST-002 · USER PRUEBA")));
  assert.ok(!textos.some((item) => item.texto === "NOTAS"));
});

test("un día con muchos eventos continúa en nuevas páginas sin perderlos", () => {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const eventos = Array.from({ length: 18 }, (_, indice) => ({
    hora: `${String(indice).padStart(2, "0")}:00`, placa: `TEST-${indice}`,
    tiposAlerta: ["PICO_RECARGA"],
  }));
  const calendario: DatosCalendarioAgenda = { mes: 11, anio: 2026,
    dias: [{ numeroDia: 1, eventos, cantidadAlertas: 18, tieneAlertas: true }] };
  const resultado = CalendarioAgendaPDF.render(doc, {
    calendario, startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
  });
  const pdf = doc.output();
  for (const evento of eventos) assert.ok(pdf.includes(evento.placa));
  assert.ok(resultado.paginasAgregadas >= 1);
  assert.ok(pdf.includes("CONT."));
});
