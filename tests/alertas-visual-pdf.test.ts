import assert from "node:assert/strict";
import { test } from "node:test";
import { jsPDF } from "jspdf";
import { AlertasVisualPDF } from "../src/alertas-visual-pdf.ts";
import { adaptarDatosReporte } from "../src/reporte-data-adapter.ts";
import { resultadoAlertasNoviembre2026 } from "./fixtures/resultado-alertas-noviembre-2026.mjs";

test("representa las nueve incidencias y pagina las evidencias acumulativas", () => {
  const datos = adaptarDatosReporte(resultadoAlertasNoviembre2026);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const resultado = AlertasVisualPDF.render(doc, {
    alertas: datos.alertas, periodo: datos.periodo,
    startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
  });
  const pdf = doc.output();
  assert.ok(resultado.paginasAgregadas >= 2);
  for (const nombre of ["Repostaje en viernes", "Fuera de jornada", "Múltiples repostajes",
    "Pico de recarga", "Kilometraje excedido", "Presupuesto excedido"]) {
    assert.ok(pdf.includes(nombre));
  }
  assert.ok(pdf.includes("Promedio de las cinco anteriores"));
  assert.ok(pdf.includes("Límite permitido"));
  assert.ok(pdf.includes("Exceso porcentual"));
  assert.ok(pdf.includes("Desglose por vehículo"));
  assert.ok(!pdf.includes("Alcance: vehículo"));
  assert.ok(pdf.includes("Alcance: global"));
  assert.ok(pdf.includes("Hoja de Excel -"));
  assert.ok(pdf.includes("CINCO REPOSTAJES ANTERIORES"));
  assert.ok(pdf.includes("27/10/2026 09:00"));
  assert.ok(!pdf.includes("Límite mínimo"));
  assert.ok(!pdf.includes("Límite máximo"));
  assert.ok(!pdf.includes("Fecha: null"));
  assert.ok(pdf.indexOf("16/11/2026 08:00") < pdf.indexOf("16/11/2026 15:00"));
});

test("muestra estado vacío y tolera campos opcionales ausentes", () => {
  const docVacio = new jsPDF({ unit: "mm", format: "a4" });
  AlertasVisualPDF.render(docVacio, { alertas: [], periodo: { inicio: "2026-11-01", fin: "2026-11-30" },
    startY: 20, marginX: 16, contentWidth: 178 });
  assert.ok(docVacio.output().includes("Sin incidencias en el período consultado"));

  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  const parcial = { ...entrada.alertas[0], hora: undefined, empleado: undefined,
    detalles: undefined, repostajes: undefined };
  entrada.alertas = [parcial];
  const datos = adaptarDatosReporte(entrada);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  AlertasVisualPDF.render(doc, { alertas: datos.alertas, periodo: datos.periodo,
    startY: 20, marginX: 16, contentWidth: 178 });
  assert.ok(doc.output().includes("Repostaje en viernes"));
});

test("muchas alertas continúan en páginas nuevas sin perder descripciones", () => {
  const base = adaptarDatosReporte(resultadoAlertasNoviembre2026).alertas[0];
  const alertas = Array.from({ length: 35 }, (_, indice) => ({ ...base,
    id: `alerta-${indice + 1}`, descripcion: `Incidencia de prueba número ${indice + 1}` }));
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const resultado = AlertasVisualPDF.render(doc, { alertas,
    periodo: { inicio: "2026-11-01", fin: "2026-11-30" },
    startY: 20, marginX: 16, contentWidth: 178, bottomY: 280 });
  assert.ok(resultado.paginasAgregadas >= 4);
  const pdf = doc.output();
  for (let indice = 1; indice <= 35; indice++) {
    assert.ok(pdf.includes(`Incidencia de prueba número ${indice}`));
  }
});
