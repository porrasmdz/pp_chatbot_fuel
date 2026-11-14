import { GoogleAuth } from "google-auth-library";
import { google } from "googleapis";
import { normalizeDate, normalizeTime, type SheetRows, type SheetValue } from "./alertas-rules.js";

export type PeriodoIndicadores = { inicio: string; fin: string };
export type PuntoRendimiento = { fecha: string; kmPorGalon: number };
export type PuntoIndicadorDiario = { fecha: string; kmPorGalon: number | null;
  costoPorKm: number | null };
export type PromedioIndicadorDiario = PuntoIndicadorDiario & {
  vehiculosConRendimiento: number; vehiculosConCosto: number;
};
export type VehiculoCombustible = {
  placa: string; empleado: string | null; kilometrajeInicial: number | null;
  kilometrajeFinal: number | null; kmRecorridos: number | null; validadorKilometraje: string;
  galonesRepostados: number | null; gastoCombustible: number | null;
  kmPorGalon: number | null; kmPorDolar: number | null; costoPorKm: number | null;
  referenciaAnterior: { periodo: PeriodoIndicadores; kmPorGalon: number; variacionPorcentual: number } | null;
  tendencia: PuntoRendimiento[];
  serieDiaria: PuntoIndicadorDiario[];
};
export type DatosIndicadoresCombustible = {
  periodo: PeriodoIndicadores;
  periodoDatos: PeriodoIndicadores | null;
  resumen: { kmRecorridos: number | null; galonesRepostados: number | null;
    gastoCombustible: number | null; kmPorGalon: number | null; costoPorKm: number | null;
    vehiculosEvaluados: number };
  resumenPeriodo?: { registros: number; repostajes: number; gastoTotal: number;
    galonesTotal: number; precioMedioPorGalon: number | null;
    gastoPromedioPorRepostaje: number | null };
  controlPresupuesto?: { presupuesto: number | null; porcentajeUtilizado: number | null;
    saldoDisponible: number | null; validador: string | null };
  recorridoGeneral?: { kmPromedio: number | null; kmPorDolar: number | null;
    costoPor100Km: number | null };
  vehiculos: VehiculoCombustible[];
  promediosDiarios: PromedioIndicadorDiario[];
  interpretaciones: string[];
  advertencias: string[];
};

type Registro = { fecha: string; hora: string | null; placa: string; kilometraje: number | null;
  galones: number | null; valor: number | null; factura: string | null;
  combustible: string; estacion: string; fila: number };

const normal = (value: SheetValue | undefined) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toUpperCase();
const texto = (value: SheetValue | undefined) => String(value ?? "").trim();
function numero(value: SheetValue | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = texto(value).replace(/[$\s]/g, "");
  if (!raw) return null;
  const parsed = Number(raw.includes(",") && raw.includes(".")
    ? raw.lastIndexOf(",") > raw.lastIndexOf(".") ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, "")
    : raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}
function columnas(rows: SheetRows, nombres: string[]): { inicio: number; mapa: Map<string, number> } {
  for (const [indice, row] of rows.entries()) {
    const mapa = new Map(row.map((value, column) => [normal(value), column] as const));
    if (nombres.every(nombre => mapa.has(normal(nombre)))) return { inicio: indice + 1, mapa };
  }
  throw new Error(`Faltan columnas requeridas: ${nombres.join(", ")}`);
}
const celda = (row: SheetValue[], mapa: Map<string, number>, nombre: string) => row[mapa.get(normal(nombre)) ?? -1];
const fechaValida = (fecha: string) => /^\d{4}-\d{2}-\d{2}$/.test(fecha)
  && normalizeDate(fecha) === fecha;

function periodoAnterior(periodo: PeriodoIndicadores): PeriodoIndicadores | null {
  if (periodo.inicio.slice(8) !== "01" || periodo.inicio.slice(0, 7) !== periodo.fin.slice(0, 7)) return null;
  const inicio = new Date(`${periodo.inicio}T12:00:00Z`);
  const fin = new Date(`${periodo.fin}T12:00:00Z`);
  const dias = Math.round((fin.getTime() - inicio.getTime()) / 86_400_000) + 1;
  const anterior = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() - 1, 1, 12));
  const ultimoAnterior = new Date(Date.UTC(anterior.getUTCFullYear(), anterior.getUTCMonth() + 1, 0, 12)).getUTCDate();
  if (dias > ultimoAnterior) return null;
  const finAnterior = new Date(Date.UTC(anterior.getUTCFullYear(), anterior.getUTCMonth(), dias, 12));
  return { inicio: anterior.toISOString().slice(0, 10), fin: finAnterior.toISOString().slice(0, 10) };
}

function metricas(registros: Registro[]) {
  const km = registros.map(r => r.kilometraje).filter((n): n is number => n !== null && n >= 0);
  const kilometrajeInicial = km.length ? Math.min(...km) : null;
  const kilometrajeFinal = km.length ? Math.max(...km) : null;
  const kmRecorridos = km.length >= 2 && kilometrajeFinal! > kilometrajeInicial!
    ? kilometrajeFinal! - kilometrajeInicial! : null;
  const galonesValidos = registros.map(r => r.galones).filter((n): n is number => n !== null && n > 0);
  const gastoValido = registros.map(r => r.valor).filter((n): n is number => n !== null && n >= 0);
  const galonesRepostados = registros.length && galonesValidos.length === registros.length
    ? galonesValidos.reduce((a, b) => a + b, 0) : null;
  const gastoCombustible = registros.length && gastoValido.length === registros.length
    ? gastoValido.reduce((a, b) => a + b, 0) : null;
  return { kilometrajeInicial, kilometrajeFinal, kmRecorridos, galonesRepostados, gastoCombustible,
    kmPorGalon: kmRecorridos !== null && galonesRepostados ? kmRecorridos / galonesRepostados : null,
    kmPorDolar: kmRecorridos !== null && gastoCombustible ? kmRecorridos / gastoCombustible : null,
    costoPorKm: kmRecorridos !== null && gastoCombustible !== null ? gastoCombustible / kmRecorridos : null };
}

function puntosTendencia(registros: Registro[]): PuntoRendimiento[] {
  const ordenados = [...registros].sort((a, b) => a.fecha.localeCompare(b.fecha)
    || (a.hora ?? "").localeCompare(b.hora ?? "") || a.fila - b.fila);
  const puntos: PuntoRendimiento[] = [];
  const acumulados: Registro[] = [];
  for (const registro of ordenados) {
    acumulados.push(registro);
    if (acumulados.length < 3) continue;
    const rendimiento = metricas(acumulados).kmPorGalon;
    if (rendimiento !== null) {
      if (puntos.at(-1)?.fecha === registro.fecha) puntos[puntos.length - 1] = { fecha: registro.fecha, kmPorGalon: rendimiento };
      else puntos.push({ fecha: registro.fecha, kmPorGalon: rendimiento });
    }
  }
  return puntos.length >= 2 ? puntos : [];
}

function fechasEnPeriodo(inicio: string, fin: string): string[] {
  if (fin < inicio) return [];
  const fechas: string[] = [];
  const cursor = new Date(`${inicio}T12:00:00Z`);
  while (cursor.toISOString().slice(0, 10) <= fin) {
    fechas.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return fechas;
}

/** Reconstruye indicadores desde Matriz sin alterar los parámetros de la hoja. */
export function calcularIndicadoresCombustible(fuentes: {
  matriz: SheetRows; personas: SheetRows; parametros?: SheetRows;
}, periodo: PeriodoIndicadores, ahora = new Date()): DatosIndicadoresCombustible {
  if (!fechaValida(periodo.inicio) || !fechaValida(periodo.fin) || periodo.inicio > periodo.fin
    || periodo.inicio.slice(0, 7) !== periodo.fin.slice(0, 7)) {
    throw new Error("El período de indicadores debe ser un rango válido dentro de un mes");
  }
  const hoy = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Guayaquil",
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(ahora).map(p => [p.type, p.value]));
  const corte = `${hoy.year}-${hoy.month}-${hoy.day}`;
  const finEfectivo = periodo.fin < corte ? periodo.fin : corte;
  const advertencias: string[] = [];
  if (periodo.fin > corte) advertencias.push(`El corte solicitado es futuro; se incluyen registros hasta ${corte}.`);
  const { inicio, mapa } = columnas(fuentes.matriz,
    ["KILOMETRAJE", "FECHA", "HORA", "Galones", "Valor de la Recarga", "PLACA", "Tipo de Combustible", "ESTACIÓN DE SERVICIO"]);
  const filtros = Object.fromEntries((fuentes.parametros ?? []).map(row => [normal(row[0]), normal(row[1])]));
  const combustible = filtros["TIPO DE COMBUSTIBLE"] || "TODOS";
  const estacion = filtros["ESTACION DE SERVICIO"] || "TODOS";
  const kmMinimo = numero(filtros["LIMITE KM MINIMO"]);
  const kmMaximo = numero(filtros["LIMITE KM MAXIMO"]);
  const presupuesto = numero(filtros["PRESUPUESTO MENSUAL"]);
  const registros: Registro[] = [];
  for (const [indice, row] of fuentes.matriz.entries()) {
    if (indice < inicio || !row.some(texto)) continue;
    const fecha = normalizeDate(celda(row, mapa, "FECHA"));
    const placa = normal(celda(row, mapa, "PLACA"));
    if (!fecha || !placa) { advertencias.push(`Matriz, fila ${indice + 1}: fecha o placa inválida.`); continue; }
    if (fecha > corte) continue;
    const tipo = normal(celda(row, mapa, "Tipo de Combustible"));
    const lugar = normal(celda(row, mapa, "ESTACIÓN DE SERVICIO"));
    if ((combustible !== "TODOS" && tipo !== combustible) || (estacion !== "TODOS" && lugar !== estacion)) continue;
    const galones = numero(celda(row, mapa, "Galones"));
    const kilometraje = numero(celda(row, mapa, "KILOMETRAJE"));
    const valorRecarga = numero(celda(row, mapa, "Valor de la Recarga"));
    if (fecha >= periodo.inicio && fecha <= finEfectivo
      && (galones === null || galones <= 0 || kilometraje === null || valorRecarga === null || valorRecarga < 0)) {
      advertencias.push(`Matriz, fila ${indice + 1}: galones, valor o kilometraje insuficientes.`);
    }
    registros.push({ fecha, hora: normalizeTime(celda(row, mapa, "HORA")), placa,
      kilometraje: kilometraje !== null && kilometraje >= 0 ? kilometraje : null,
      galones: galones !== null && galones > 0 ? galones : null,
      valor: valorRecarga !== null && valorRecarga >= 0 ? valorRecarga : null,
      factura: texto(celda(row, mapa, "NÚMERO DE FACTURA")) || null,
      combustible: tipo, estacion: lugar, fila: indice + 1 });
  }
  const empleados = new Map<string, string>();
  const personas = columnas(fuentes.personas, ["NOMBRE", "PLACA"]);
  for (const row of fuentes.personas.slice(personas.inicio)) {
    const placa = normal(celda(row, personas.mapa, "PLACA"));
    const empleado = texto(celda(row, personas.mapa, "NOMBRE"));
    if (placa && empleado && !empleados.has(placa)) empleados.set(placa, empleado);
  }
  const actual = registros.filter(r => r.fecha >= periodo.inicio && r.fecha <= finEfectivo);
  const fechas = fechasEnPeriodo(periodo.inicio, finEfectivo);
  const anterior = finEfectivo >= periodo.inicio
    ? periodoAnterior({ inicio: periodo.inicio, fin: finEfectivo }) : null;
  const placas = [...new Set(actual.map(r => r.placa))].sort();
  const vehiculos = placas.map(placa => {
    const propios = actual.filter(r => r.placa === placa);
    const m = metricas(propios);
    const previo = anterior ? metricas(registros.filter(r => r.placa === placa
      && r.fecha >= anterior.inicio && r.fecha <= anterior.fin)) : null;
    const referenciaAnterior = m.kmPorGalon !== null && previo?.kmPorGalon
      ? { periodo: anterior!, kmPorGalon: previo.kmPorGalon,
        variacionPorcentual: (m.kmPorGalon / previo.kmPorGalon - 1) * 100 } : null;
    return { placa, empleado: empleados.get(placa) ?? null, ...m,
      validadorKilometraje: m.kmRecorridos === null || kmMinimo === null || kmMaximo === null
        ? "Sin datos suficientes" : m.kmRecorridos > kmMaximo ? "EXCEDIÓ"
          : m.kmRecorridos >= kmMinimo ? "DENTRO DEL LÍMITE" : "OK",
      referenciaAnterior, tendencia: puntosTendencia(propios),
      serieDiaria: fechas.map(fecha => {
        const acumulado = metricas(propios.filter(r => r.fecha <= fecha));
        return { fecha, kmPorGalon: acumulado.kmPorGalon, costoPorKm: acumulado.costoPorKm };
      }) };
  });
  const promediosDiarios: PromedioIndicadorDiario[] = fechas.map((fecha, indice) => {
    const rendimientos = vehiculos.map(v => v.serieDiaria[indice].kmPorGalon)
      .filter((n): n is number => n !== null);
    const costos = vehiculos.map(v => v.serieDiaria[indice].costoPorKm)
      .filter((n): n is number => n !== null);
    return { fecha,
      kmPorGalon: rendimientos.length ? rendimientos.reduce((a, b) => a + b, 0) / rendimientos.length : null,
      costoPorKm: costos.length ? costos.reduce((a, b) => a + b, 0) / costos.length : null,
      vehiculosConRendimiento: rendimientos.length, vehiculosConCosto: costos.length };
  });
  const kmValidos = vehiculos.filter(v => v.kmRecorridos !== null);
  const kmRecorridos = kmValidos.length ? kmValidos.reduce((sum, v) => sum + v.kmRecorridos!, 0) : null;
  const galones = vehiculos.map(v => v.galonesRepostados).filter((n): n is number => n !== null);
  const gastos = vehiculos.map(v => v.gastoCombustible).filter((n): n is number => n !== null);
  const galonesRepostados = vehiculos.length && galones.length === vehiculos.length
    ? galones.reduce((a, b) => a + b, 0) : null;
  const gastoCombustible = vehiculos.length && gastos.length === vehiculos.length
    ? gastos.reduce((a, b) => a + b, 0) : null;
  const galonesComparables = kmValidos.reduce((sum, v) => sum + (v.galonesRepostados ?? 0), 0);
  const costoComparable = kmValidos.reduce((sum, v) => sum + (v.gastoCombustible ?? 0), 0);
  const comparablesConGalones = kmValidos.every(v => v.galonesRepostados !== null);
  const comparablesConCosto = kmValidos.every(v => v.gastoCombustible !== null);
  const resumen = { kmRecorridos, galonesRepostados, gastoCombustible,
    kmPorGalon: kmRecorridos !== null && comparablesConGalones && galonesComparables > 0
      ? kmRecorridos / galonesComparables : null,
    costoPorKm: kmRecorridos !== null && comparablesConCosto && costoComparable > 0
      ? costoComparable / kmRecorridos : null,
    vehiculosEvaluados: placas.length };
  const repostajes = actual.filter(r => r.factura).length;
  const gastoTotal = actual.reduce((sum, registro) => sum + (registro.valor ?? 0), 0);
  const galonesTotal = actual.reduce((sum, registro) => sum + (registro.galones ?? 0), 0);
  const resumenPeriodo = { registros: actual.length, repostajes, gastoTotal, galonesTotal,
    precioMedioPorGalon: galonesTotal > 0 ? gastoTotal / galonesTotal : null,
    gastoPromedioPorRepostaje: repostajes > 0 ? gastoTotal / repostajes : null };
  const saldoDisponible = presupuesto !== null ? presupuesto - gastoTotal : null;
  const controlPresupuesto = { presupuesto,
    porcentajeUtilizado: presupuesto !== null && presupuesto > 0
      ? gastoTotal / presupuesto : null,
    saldoDisponible, validador: saldoDisponible === null ? null
      : saldoDisponible < 0 ? "DESCUADRE" : "OK" };
  const recorridoGeneral = {
    kmPromedio: kmValidos.length ? kmRecorridos! / kmValidos.length : null,
    kmPorDolar: kmRecorridos !== null && comparablesConCosto && costoComparable > 0
      ? kmRecorridos / costoComparable : null,
    costoPor100Km: resumen.costoPorKm === null ? null : resumen.costoPorKm * 100,
  };
  if (kmValidos.length < vehiculos.length) advertencias.push("Los kilómetros globales abarcan solo vehículos con al menos dos lecturas válidas.");
  const interpretaciones: string[] = [];
  const rendimientos = vehiculos.filter(v => v.kmPorGalon !== null).sort((a, b) => b.kmPorGalon! - a.kmPorGalon!);
  if (rendimientos.length > 1) interpretaciones.push(`${rendimientos[0].placa} registra el mayor rendimiento estimado entre los vehículos con datos comparables.`);
  const costos = vehiculos.filter(v => v.costoPorKm !== null).sort((a, b) => b.costoPorKm! - a.costoPorKm!);
  if (costos.length > 1) interpretaciones.push(`${costos[0].placa} registra el mayor costo por kilómetro del período.`);
  for (const v of vehiculos) if (v.referenciaAnterior) {
    const cambio = v.referenciaAnterior.variacionPorcentual;
    interpretaciones.push(`El rendimiento estimado de ${v.placa} ${cambio < 0 ? "disminuyó" : cambio > 0 ? "aumentó" : "se mantuvo"} respecto al período anterior comparable (${Math.abs(cambio).toFixed(1).replace(".", ",")} %${cambio < 0 ? " menos" : cambio > 0 ? " más" : ""}).`);
  }
  if (!vehiculos.some(v => v.referenciaAnterior)) interpretaciones.push("No hay una referencia histórica comparable para determinar la evolución del rendimiento.");
  return { periodo: { ...periodo },
    periodoDatos: finEfectivo >= periodo.inicio ? { inicio: periodo.inicio, fin: finEfectivo } : null,
    resumen, resumenPeriodo, controlPresupuesto, recorridoGeneral,
    vehiculos, promediosDiarios, interpretaciones, advertencias };
}

export class IndicadoresCombustibleService {
  constructor(private readonly config: { spreadsheetId: string; credentialsPath: string }) {
    if (!config.spreadsheetId || !config.credentialsPath) throw new Error("Configura GOOGLE_SPREADSHEET_ID y GOOGLE_APPLICATION_CREDENTIALS");
  }
  static fromEnv() {
    return new IndicadoresCombustibleService({ spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID ?? "",
      credentialsPath: process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "" });
  }
  async obtenerIndicadores(periodo: PeriodoIndicadores): Promise<DatosIndicadoresCombustible> {
    const auth = new GoogleAuth({ keyFile: this.config.credentialsPath,
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
    const sheets = google.sheets({ version: "v4", auth });
    const ranges = ["Matriz!A:S", "Personas!A:C", "PARAMETROS!A:B"];
    const response = await sheets.spreadsheets.values.batchGet({ spreadsheetId: this.config.spreadsheetId,
      ranges, valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" });
    if (response.data.valueRanges?.length !== ranges.length) throw new Error("Respuesta incompleta de Google Sheets para indicadores");
    const [matriz, personas, parametros] = response.data.valueRanges.map(v => (v.values ?? []) as SheetRows);
    return calcularIndicadoresCombustible({ matriz, personas, parametros }, periodo);
  }
}
