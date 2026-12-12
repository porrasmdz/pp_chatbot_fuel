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
  assert.ok(pdf.includes("DESGLOSE POR VEHÍCULO"));
  assert.ok(pdf.includes("DATOS DE RESPALDO"));
  assert.ok(pdf.includes("Dato"));
  assert.ok(pdf.includes("Valor"));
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

test("muestra una foto observada con nitidez, motivo y hoja de origen", () => {
  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  entrada.alertas.push({ id: "foto-fila-2", tipo: "FOTO_OBSERVADA", alcance: "DIA",
    fecha: "2026-11-06", hora: "18:35", placa: null, empleado: null,
    descripcion: "La foto de factura se recibió con nitidez reducida.",
    origen: "FOTOS_SIN_NITIDEZ", detalles: { tipoFoto: "FACTURA",
      nitidezPorcentaje: 62, contacto: "123@lid", observacion: "NÚMERO DE FACTURA NO SE VE" } });
  const datos = adaptarDatosReporte(entrada);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  AlertasVisualPDF.render(doc, { alertas: datos.alertas.filter(alerta => alerta.tipo === "FOTO_OBSERVADA"),
    periodo: datos.periodo, startY: 20, marginX: 16, contentWidth: 178, bottomY: 280 });
  const pdf = doc.output();
  assert.ok(pdf.includes("Foto con observaciones"));
  assert.ok(pdf.includes("06/11/2026"));
  assert.ok(pdf.includes("Nitidez"));
  assert.ok(pdf.includes("62 %"));
  assert.ok(pdf.includes("Hoja de Excel - FOTOS_SIN_NITIDEZ"));
});

test("agrupa todas las fotos observadas en una tabla al ancho del bloque", () => {
  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  const originales = Array.from({ length: 3 }, (_, indice) => ({
    id: `foto-${indice}`, tipo: "FOTO_OBSERVADA", alcance: "DIA",
    fecha: "2026-11-06", hora: `${String(10 + indice).padStart(2, "0")}:00`,
    placa: null, empleado: null, descripcion: "Foto observada", origen: "FOTOS_SIN_NITIDEZ",
    detalles: { tipoFoto: indice ? "TABLERO" : "FACTURA", nitidezPorcentaje: 60 + indice,
      contacto: `CONTACTO-${indice}`, observacion: `CAMPO-${indice} NO SE VE` },
  }));
  entrada.alertas.push(...originales);
  const datos = adaptarDatosReporte(entrada);
  const fotos = datos.alertas.filter(alerta => alerta.tipo === "FOTO_OBSERVADA");
  const copia = structuredClone(fotos);
  const titulos: string[] = [];
  const tablas: Array<{ tabla: { encabezados: string[]; filas: (string | number)[][];
    indexable?: boolean; mostrarLeyenda?: boolean }; x: number; ancho: number }> = [];
  AlertasVisualPDF.render(new jsPDF({ unit: "mm", format: "a4" }), {
    alertas: fotos, periodo: datos.periodo, startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
    onAlertTitle: titulo => { titulos.push(titulo); return titulo; },
    onTable: (tabla, startY, x, ancho) => {
      tablas.push({ tabla, x, ancho });
      return { endY: startY + 15, paginasAgregadas: 0 };
    },
  });
  assert.deepEqual(titulos, ["Foto con observaciones"]);
  assert.equal(tablas.length, 1);
  assert.deepEqual(tablas[0].tabla.encabezados,
    ["Fecha y hora", "Tipo de foto", "Nitidez", "Contacto", "Observación"]);
  assert.deepEqual(tablas[0].tabla.filas.map(fila => fila[3]),
    ["CONTACTO-0", "CONTACTO-1", "CONTACTO-2"]);
  assert.equal(tablas[0].x, 31);
  assert.equal(tablas[0].ancho, 160);
  assert.equal(tablas[0].tabla.indexable, false);
  assert.equal(tablas[0].tabla.mostrarLeyenda, false);
  assert.deepEqual(fotos, copia);
});

test("agrupa los reintentos máximos en una sola tabla al ancho del bloque", () => {
  const entrada = structuredClone(resultadoAlertasNoviembre2026);
  entrada.alertas.push(...["10:00", "12:00"].map((hora, indice) => ({
    id: `reintento-${indice}`, tipo: "REINTENTOS_MAX", alcance: "DIA",
    fecha: "2026-11-13", hora, placa: null, empleado: null,
    descripcion: "Aclaración agotada", origen: "REINTENTOS_MAX",
    detalles: { contacto: `CONTACTO-${indice}`, ultimoErrorEnviado: `Falta CAMPO-${indice}.`,
      ultimoTextoRecibido: "texto sin formato" },
  })));
  const datos = adaptarDatosReporte(entrada);
  const titulos: string[] = [];
  const tablas: Array<{ encabezados: string[]; filas: (string | number)[][]; ancho: number }> = [];
  AlertasVisualPDF.render(new jsPDF({ unit: "mm", format: "a4" }), {
    alertas: datos.alertas.filter(alerta => alerta.tipo === "REINTENTOS_MAX"),
    periodo: datos.periodo, startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
    onAlertTitle: titulo => { titulos.push(titulo); return titulo; },
    onTable: (tabla, startY, _x, ancho) => {
      tablas.push({ encabezados: tabla.encabezados, filas: tabla.filas, ancho });
      return { endY: startY + 15, paginasAgregadas: 0 };
    },
  });
  assert.deepEqual(titulos, ["Aclaraciones sin validar"]);
  assert.equal(tablas.length, 1);
  assert.deepEqual(tablas[0].encabezados, ["Fecha y hora", "Contacto", "Último error enviado"]);
  assert.deepEqual(tablas[0].filas.map(fila => fila[1]), ["CONTACTO-0", "CONTACTO-1"]);
  assert.equal(tablas[0].ancho, 160);
});

test("una tabla extensa de fotos continúa en páginas sin perder filas", () => {
  const base = adaptarDatosReporte({ ...structuredClone(resultadoAlertasNoviembre2026),
    alertas: [{ id: "foto-base", tipo: "FOTO_OBSERVADA", alcance: "DIA",
      fecha: "2026-11-06", hora: "10:00", placa: null, empleado: null,
      descripcion: "Foto observada", origen: "FOTOS_SIN_NITIDEZ",
      detalles: { tipoFoto: "FACTURA", nitidezPorcentaje: 65, contacto: "CONTACTO-0" } }],
  }).alertas[0];
  const alertas = Array.from({ length: 80 }, (_, indice) => ({ ...base,
    id: `foto-${indice}`, detalles: { ...base.detalles, contacto: `CONTACTO-${indice}` } }));
  const titulos: string[] = [];
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const resultado = AlertasVisualPDF.render(doc, { alertas,
    periodo: { inicio: "2026-11-01", fin: "2026-11-30" },
    startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
    onAlertTitle: titulo => { titulos.push(titulo); return titulo; } });
  const pdf = doc.output();
  assert.deepEqual(titulos, ["Foto con observaciones"]);
  assert.ok(resultado.paginasAgregadas >= 1 && resultado.paginasAgregadas < 10);
  for (let indice = 0; indice < 80; indice++) assert.ok(pdf.includes(`CONTACTO-${indice}`));
});

test("ordena incidencias rojas, amarillas y luego las demás sin mutar la entrada", () => {
  const datos = adaptarDatosReporte(resultadoAlertasNoviembre2026);
  const ordenOriginal = datos.alertas.map(alerta => alerta.id);
  const titulos: string[] = [];
  AlertasVisualPDF.render(new jsPDF({ unit: "mm", format: "a4" }), {
    alertas: datos.alertas, periodo: datos.periodo,
    startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
    onAlertTitle: titulo => { titulos.push(titulo); return `${titulos.length}. ${titulo}`; },
  });
  const grupo = (titulo: string) => /Repostaje en viernes|Kilometraje excedido|Presupuesto excedido/.test(titulo)
    ? 0 : /Pico de recarga|Kilometraje en el límite/.test(titulo) ? 1 : 2;
  assert.deepEqual(titulos.map(grupo), [...titulos.map(grupo)].sort());
  assert.deepEqual(datos.alertas.map(alerta => alerta.id), ordenOriginal);
});

test("agrupa todos los repostajes de viernes en una alerta visual y una tabla", () => {
  const datos = adaptarDatosReporte(resultadoAlertasNoviembre2026);
  const originales = structuredClone(datos.alertas);
  const titulos: string[] = [];
  const tablas: Array<{ encabezados: string[]; filas: (string | number)[][];
    indexable?: boolean; mostrarLeyenda?: boolean }> = [];
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  AlertasVisualPDF.render(doc, { alertas: datos.alertas, periodo: datos.periodo,
    startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
    onAlertTitle: titulo => { titulos.push(titulo); return `${titulos.length}. ${titulo}`; },
    onTable: (tabla, startY) => {
      tablas.push(tabla);
      return { endY: startY + 7 * (tabla.filas.length + 1), paginasAgregadas: 0 };
    } });
  assert.equal(titulos.filter(titulo => titulo === "Repostaje en viernes").length, 1);
  const viernes = tablas.find(tabla => tabla.encabezados[1] === "Placa / empleado");
  assert.ok(viernes);
  assert.equal(viernes.filas.length, 3);
  assert.deepEqual(viernes.filas.map(fila => fila[0]),
    ["06/11/2026 10:00", "13/11/2026 12:00", "20/11/2026 19:00"]);
  assert.ok(viernes.filas.every(fila => String(fila[1]).includes("USER PRUEBA")));
  assert.equal(viernes.indexable, false);
  assert.equal(viernes.mostrarLeyenda, false);
  assert.deepEqual(datos.alertas, originales);
});

test("pagina un grupo extenso de viernes sin perder repostajes", () => {
  const base = adaptarDatosReporte(resultadoAlertasNoviembre2026).alertas
    .find(alerta => alerta.tipo === "REPOSTAJE_VIERNES")!;
  const alertas = Array.from({ length: 36 }, (_, indice) => ({ ...base,
    id: `viernes-${indice}`, repostajes: [{ ...base.repostajes[0],
      idRegistro: `viernes-${indice}`, hora: `${String(indice % 24).padStart(2, "0")}:00`,
      numeroFactura: `FACT-VIERNES-${indice}` }] }));
  const titulos: string[] = [];
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const resultado = AlertasVisualPDF.render(doc, { alertas,
    periodo: { inicio: "2026-11-01", fin: "2026-11-30" },
    startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
    onAlertTitle: titulo => { titulos.push(titulo); return titulo; } });
  assert.deepEqual(titulos, ["Repostaje en viernes"]);
  assert.ok(resultado.paginasAgregadas >= 1);
  const pdf = doc.output();
  for (let indice = 0; indice < 36; indice++) assert.ok(pdf.includes(`FACT-VIERNES-${indice}`));
});

test("el respaldo y el desglose usan tablas compactas al ancho del bloque", () => {
  const presupuesto = adaptarDatosReporte(resultadoAlertasNoviembre2026).alertas
    .find((alerta) => alerta.tipo === "PRESUPUESTO_EXCEDIDO");
  assert.ok(presupuesto);
  const tablas: Array<{ encabezados: string[]; filas: (string | number)[][];
    ancho: number; x: number; indexable?: boolean; mostrarLeyenda?: boolean }> = [];
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  AlertasVisualPDF.render(doc, { alertas: [{ ...presupuesto, repostajes: [] }],
    periodo: { inicio: "2026-11-01", fin: "2026-11-30" },
    startY: 20, marginX: 16, contentWidth: 178, bottomY: 280,
    onTable: (tabla, startY, x, ancho) => {
      tablas.push({ ...tabla, x, ancho });
      return { endY: startY + 7 * (tabla.filas.length + 1), paginasAgregadas: 0 };
    } });
  assert.deepEqual(tablas.map((tabla) => tabla.encabezados),
    [["Placa", "Gasto", "Repostajes"], ["Dato", "Valor"]]);
  assert.ok(tablas.every((tabla) => tabla.x === 31 && tabla.ancho === 160
    && tabla.indexable === false && tabla.mostrarLeyenda === false));
  assert.equal(tablas[1].filas.filter((fila) => fila[0] === "Presupuesto").length, 1);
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
  const base = adaptarDatosReporte(resultadoAlertasNoviembre2026).alertas
    .find(alerta => alerta.tipo === "FUERA_DE_JORNADA")!;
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
