import assert from "node:assert/strict";
import { test } from "node:test";
import { jsPDF } from "jspdf";
import { createCanvas } from "@napi-rs/canvas";
import { calcularIndicadoresCombustible } from "../src/indicadores-combustible-service.ts";
import { IndicadoresCombustiblePDF } from "../src/indicadores-combustible-pdf.ts";
import { ReportesPdfService } from "../src/reportes-pdf-service.ts";

const encabezado = ["TELF", "KILOMETRAJE", "COMBUSTIBLE", "FECHA", "HORA", "Precio por Galón",
  "Galones", "Tipo de Combustible", "Valor de la Recarga", "PLACA", "RUC ESTACIÓN",
  "ESTACIÓN DE SERVICIO", "NÚMERO DE FACTURA"];
function fila(placa: string, fecha: string, km: number | string, galones: number | string,
  valor: number | string) {
  return ["", km, "", fecha, "12:00", "", galones, "Extra", valor, placa, "", "Estación", "Factura"];
}
const fuentes = {
  matriz: [encabezado,
    fila("TEST-001", "2026-10-01", 100, 10, 20),
    fila("TEST-001", "2026-10-13", 300, 10, 20),
    fila("TEST-001", "2026-11-01", 400, 10, 20),
    fila("TEST-001", "2026-11-13", 700, 10, 20),
    fila("TEST-001", "2026-11-20", 9999, 10, 20),
    fila("TEST-002", "2026-11-09", 1000, "", 10),
  ],
  personas: [["NOMBRE", "PLACA"], ["USER PRUEBA", "TEST-001"], ["OTRA PERSONA", "TEST-002"]],
  parametros: [["TIPO DE COMBUSTIBLE", "TODOS"], ["ESTACIÓN DE SERVICIO", "TODOS"],
    ["LÍMITE KM MÍNIMO", 100], ["LÍMITE KM MÁXIMO", 600],
    ["PRESUPUESTO MENSUAL", 60]],
};
const ahora = new Date("2026-11-14T12:00:00Z");

test("calcula el acumulado, excluye registros futuros y compara meses equivalentes", () => {
  const datos = calcularIndicadoresCombustible(fuentes,
    { inicio: "2026-11-01", fin: "2026-11-13" }, ahora);
  assert.equal(datos.resumen.kmRecorridos, 300);
  assert.equal(datos.resumen.galonesRepostados, null);
  assert.equal(datos.resumen.gastoCombustible, 50);
  assert.equal(datos.resumen.kmPorGalon, 15);
  assert.equal(datos.resumen.costoPorKm, 40 / 300);
  assert.equal(datos.resumenPeriodo?.registros, 3);
  assert.equal(datos.resumenPeriodo?.repostajes, 3);
  assert.equal(datos.resumenPeriodo?.gastoTotal, 50);
  assert.equal(datos.resumenPeriodo?.galonesTotal, 20);
  assert.equal(datos.resumenPeriodo?.precioMedioPorGalon, 2.5);
  assert.equal(datos.resumenPeriodo?.gastoPromedioPorRepostaje, 50 / 3);
  assert.equal(datos.controlPresupuesto?.presupuesto, 60);
  assert.equal(datos.controlPresupuesto?.saldoDisponible, 10);
  assert.equal(datos.controlPresupuesto?.validador, "OK");
  assert.equal(datos.recorridoGeneral?.kmPromedio, 300);
  assert.equal(datos.recorridoGeneral?.kmPorDolar, 300 / 40);
  assert.equal(datos.vehiculos[0].referenciaAnterior?.kmPorGalon, 10);
  assert.equal(datos.vehiculos[0].referenciaAnterior?.variacionPorcentual, 50);
  assert.equal(datos.vehiculos[1].kmRecorridos, null);
  assert.equal(datos.vehiculos[1].kmPorGalon, null);
  assert.equal(datos.vehiculos[1].validadorKilometraje, "Sin datos suficientes");
  assert.equal(datos.vehiculos[0].serieDiaria.length, 13);
  assert.equal(datos.vehiculos[0].serieDiaria[0].kmPorGalon, null);
  assert.equal(datos.promediosDiarios[12].kmPorGalon, 15);
  assert.equal(datos.promediosDiarios[12].vehiculosConRendimiento, 1);
  assert.equal(fuentes.matriz[4][1], 700);
});

test("un período futuro no incorpora registros posteriores al día actual", () => {
  const datos = calcularIndicadoresCombustible(fuentes,
    { inicio: "2026-11-01", fin: "2026-11-30" }, ahora);
  assert.equal(datos.vehiculos[0].kilometrajeFinal, 700);
  assert.ok(datos.advertencias.some(a => a.includes("futuro")));
});

test("el histograma diario promedia solo vehículos con métricas calculables", () => {
  const dosVehiculos = structuredClone(fuentes);
  dosVehiculos.matriz[6][6] = 10;
  dosVehiculos.matriz[6][8] = 20;
  dosVehiculos.matriz.push(fila("TEST-002", "2026-11-13", 1200, 10, 20));
  const datos = calcularIndicadoresCombustible(dosVehiculos,
    { inicio: "2026-11-01", fin: "2026-11-13" }, ahora);
  assert.equal(datos.promediosDiarios[11].vehiculosConRendimiento, 0);
  assert.equal(datos.promediosDiarios[12].vehiculosConRendimiento, 2);
  assert.equal(datos.promediosDiarios[12].kmPorGalon, 12.5);
  assert.equal(datos.promediosDiarios[12].costoPorKm, (40 / 300 + 40 / 200) / 2);
});

test("el componente dibuja métricas y permite continuar en otra página", () => {
  const datos = calcularIndicadoresCombustible(fuentes,
    { inicio: "2026-11-01", fin: "2026-11-13" }, ahora);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const png = createCanvas(100, 40).toBuffer("image/png");
  const graficos: Array<{ tipo: string; placas: string[] }> = [];
  const resultado = IndicadoresCombustiblePDF.render(doc, {
    datos, startY: 25, marginX: 16, contentWidth: 178, bottomY: 260,
    renderChart: (config) => {
      graficos.push({ tipo: config.type,
        placas: config.data.datasets.map(dataset => dataset.label ?? "") });
      return png;
    },
  });
  assert.equal(resultado.graficos, 4);
  assert.deepEqual(graficos.map(grafico => grafico.tipo), ["line", "line", "bar", "bar"]);
  assert.deepEqual(graficos[0].placas, ["TEST-001", "TEST-002"]);
  for (const titulo of ["RESUMEN DEL PERÍODO", "CONTROL DE PRESUPUESTO MENSUAL",
    "RECORRIDO Y RENDIMIENTO GENERAL"]) assert.ok(doc.output().includes(titulo));
  assert.ok(doc.output().includes("Km inicial"));
});

test("la plantilla reutiliza Chart.js para incorporar los gráficos reales", () => {
  const datos = calcularIndicadoresCombustible(fuentes,
    { inicio: "2026-11-01", fin: "2026-11-13" }, ahora);
  const reporte = new ReportesPdfService({ caratula: { titulo: "Prueba de indicadores" } });
  reporte.agregarIndicadoresCombustible(datos);
  const pdf = reporte.generarBuffer();
  assert.ok(pdf.length > 10_000);
  assert.ok(pdf.toString("latin1").includes("Km inicial"));
});

test("mantiene cada gráfico completo con numerosos vehículos y fechas", () => {
  const datos = calcularIndicadoresCombustible(fuentes,
    { inicio: "2026-11-01", fin: "2026-11-13" }, ahora);
  const base = datos.vehiculos[0];
  datos.vehiculos = Array.from({ length: 20 }, (_, i) => ({ ...base,
    placa: `TEST-${String(i + 1).padStart(3, "0")}`, kmPorGalon: 30 - i,
    costoPorKm: 0.05 + i / 1000, tendencia: [] }));
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const png = createCanvas(100, 40).toBuffer("image/png");
  const configuraciones: Array<{ config: any; anchoPx: number; altoPx: number }> = [];
  const resultado = IndicadoresCombustiblePDF.render(doc, {
    datos, startY: 25, marginX: 16, contentWidth: 178, bottomY: 260,
    renderChart: (config, anchoPx, altoPx) => {
      configuraciones.push({ config, anchoPx, altoPx });
      return png;
    },
  });
  assert.equal(resultado.graficos, 4);
  assert.equal(configuraciones.length, 4);
  for (const grafico of configuraciones.slice(0, 2)) {
    assert.equal(grafico.config.type, "line");
    assert.equal(grafico.config.data.datasets.length, 20);
    assert.ok(grafico.altoPx > 300);
  }
  for (const grafico of configuraciones.slice(2)) {
    assert.equal(grafico.config.type, "bar");
    assert.equal(grafico.config.data.datasets.length, 1);
    assert.equal(grafico.config.data.labels.length, datos.promediosDiarios.length);
  }
  assert.ok(resultado.paginasAgregadas >= 2);
  assert.equal(doc.getNumberOfPages(), resultado.paginasAgregadas + 1);
});
