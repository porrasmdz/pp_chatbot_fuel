import { CATALOGO_ALERTAS, type ColorAlerta, type IconoAlerta,
  type TipoAlertaPDF } from "./alertas-visual-catalogo.js";
import type { DatosCalendarioAgenda, DiaAgenda, EventoAgenda } from "./calendario-agenda-pdf.js";

export type RepostajeNormalizado = Record<string, unknown> & {
  idRegistro?: string;
  fecha?: string;
  hora?: string | null;
  placa?: string;
  valorRecarga?: number | null;
  estacion?: string | null;
  numeroFactura?: string | null;
};

export type AlertaVisualNormalizada = {
  id: string;
  tipo: TipoAlertaPDF;
  alcance: string;
  fecha: string | null;
  hora: string | null;
  placa: string | null;
  empleado: string | null;
  descripcion: string;
  origen: string | null;
  detalles: Record<string, unknown>;
  repostajes: RepostajeNormalizado[];
  repostajesAnteriores?: RepostajeNormalizado[];
  enlaceHoja?: string | null;
  titulo: string;
  color: ColorAlerta;
  icono: IconoAlerta;
  original: Record<string, unknown>;
  originales: Record<string, unknown>[];
};

export type CalendarioAdaptado = DatosCalendarioAgenda | ({ meses: DatosCalendarioAgenda[] } & Record<string, unknown>);
export type DatosReportePDF = {
  fechaGeneracion: string;
  periodo: { inicio: string; fin: string };
  resumen: Record<string, unknown> & {
    totalAlertas: number;
    totalVehiculosConAlertas: number;
    totalDiasConAlertas: number;
  };
  calendario: CalendarioAdaptado;
  alertas: AlertaVisualNormalizada[];
  erroresLectura: unknown[];
  erroresConciliacion: unknown[];
};

function objeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function campoTexto(valor: unknown, nombre: string): string {
  if (typeof valor !== "string" || !valor.trim()) throw new Error(`${nombre} debe ser un texto no vacío`);
  return valor;
}

function opcionalTexto(valor: unknown, nombre: string): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") throw new Error(`${nombre} debe ser texto o null`);
  return valor;
}

function fecha(valor: unknown, nombre: string): string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    throw new Error(`${nombre} debe tener formato YYYY-MM-DD`);
  }
  const fechaUTC = new Date(`${valor}T12:00:00Z`);
  if (Number.isNaN(fechaUTC.getTime()) || fechaUTC.toISOString().slice(0, 10) !== valor) {
    throw new Error(`${nombre} no es una fecha válida`);
  }
  return valor;
}

function numeroNoNegativo(valor: unknown, nombre: string): number {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0) {
    throw new Error(`${nombre} debe ser un número no negativo`);
  }
  return valor;
}

function arreglo(valor: unknown, nombre: string): unknown[] {
  if (!Array.isArray(valor)) throw new Error(`${nombre} debe ser un arreglo`);
  return valor;
}

function adaptarMes(valor: unknown, idsGlobales: Map<string, EventoAgenda & Record<string, unknown>>,
  nombre: string): DatosCalendarioAgenda {
  if (!objeto(valor)) throw new Error(`${nombre} debe ser un objeto`);
  const mes = valor.mes;
  const anio = valor.anio;
  if (!Number.isInteger(mes) || (mes as number) < 1 || (mes as number) > 12
    || !Number.isInteger(anio) || (anio as number) < 1) throw new Error(`${nombre} tiene mes o año inválido`);
  const dias = arreglo(valor.dias, `${nombre}.dias`).map((diaValor, indice): DiaAgenda => {
    if (!objeto(diaValor)) throw new Error(`${nombre}.dias[${indice}] debe ser un objeto`);
    const dia = structuredClone(diaValor);
    const fechaDia = fecha(dia.fecha, `${nombre}.dias[${indice}].fecha`);
    if (!Number.isInteger(dia.numeroDia) || (dia.numeroDia as number) < 1 || (dia.numeroDia as number) > 31) {
      throw new Error(`${nombre}.dias[${indice}].numeroDia es inválido`);
    }
    if (fechaDia.slice(0, 7) !== `${anio}-${String(mes).padStart(2, "0")}`
      || Number(fechaDia.slice(8, 10)) !== dia.numeroDia) {
      throw new Error(`${nombre}.dias[${indice}] no coincide con el mes o número de día`);
    }
    if (dia.diaSemana !== undefined && typeof dia.diaSemana !== "string") {
      throw new Error(`${nombre}.dias[${indice}].diaSemana debe ser texto`);
    }
    const eventos: (EventoAgenda & Record<string, unknown>)[] = [];
    for (const [posicion, eventoValor] of arreglo(dia.eventos ?? [], `${nombre}.dias[${indice}].eventos`).entries()) {
      if (!objeto(eventoValor)) throw new Error(`${nombre}.dias[${indice}].eventos[${posicion}] debe ser un objeto`);
      const evento = structuredClone(eventoValor) as EventoAgenda & Record<string, unknown>;
      if (evento.fecha !== undefined && evento.fecha !== null) fecha(evento.fecha,
        `${nombre}.dias[${indice}].eventos[${posicion}].fecha`);
      if (evento.hora !== undefined && evento.hora !== null && typeof evento.hora !== "string") {
        throw new Error(`${nombre}.dias[${indice}].eventos[${posicion}].hora debe ser texto`);
      }
      if (evento.tiposAlerta !== undefined && !Array.isArray(evento.tiposAlerta)) {
        throw new Error(`${nombre}.dias[${indice}].eventos[${posicion}].tiposAlerta debe ser un arreglo`);
      }
      const id = typeof evento.idRegistro === "string" && evento.idRegistro ? evento.idRegistro : null;
      if (id && idsGlobales.has(id)) {
        const previo = idsGlobales.get(id)!;
        previo.tiposAlerta = [...new Set([...(previo.tiposAlerta ?? []), ...(evento.tiposAlerta ?? [])])];
        const duplicados = (previo.duplicadosOriginales as unknown[] | undefined) ?? [];
        previo.duplicadosOriginales = [...duplicados, evento];
        for (const [clave, valorCampo] of Object.entries(evento)) {
          if ((previo[clave] === undefined || previo[clave] === null) && valorCampo !== undefined) previo[clave] = valorCampo;
        }
        continue;
      }
      if (id) idsGlobales.set(id, evento);
      eventos.push(evento);
    }
    return { ...dia, fecha: fechaDia, numeroDia: dia.numeroDia as number, eventos } as DiaAgenda;
  });
  return { ...structuredClone(valor), mes: mes as number, anio: anio as number, dias } as DatosCalendarioAgenda;
}

function adaptarAlerta(valor: unknown, indice: number): AlertaVisualNormalizada {
  if (!objeto(valor)) throw new Error(`alertas[${indice}] debe ser un objeto`);
  const original = structuredClone(valor);
  const id = campoTexto(valor.id, `alertas[${indice}].id`);
  const tipo = campoTexto(valor.tipo, `alertas[${indice}].tipo`) as TipoAlertaPDF;
  const meta = CATALOGO_ALERTAS[tipo];
  if (!meta) throw new Error(`Tipo de alerta desconocido: ${tipo}`);
  const alcance = campoTexto(valor.alcance, `alertas[${indice}].alcance`);
  const fechaAlerta = opcionalTexto(valor.fecha, `alertas[${indice}].fecha`);
  if (fechaAlerta !== null) fecha(fechaAlerta, `alertas[${indice}].fecha`);
  const detalles = valor.detalles === undefined || valor.detalles === null ? {} : valor.detalles;
  if (!objeto(detalles)) throw new Error(`alertas[${indice}].detalles debe ser un objeto`);
  const repostajes = valor.repostajes === undefined || valor.repostajes === null ? []
    : arreglo(valor.repostajes, `alertas[${indice}].repostajes`);
  const anteriores = valor.repostajesAnteriores ?? detalles.repostajesAnteriores;
  const repostajesAnteriores = anteriores === undefined || anteriores === null ? []
    : arreglo(anteriores, `alertas[${indice}].repostajesAnteriores`);
  const enlaceHoja = valor.enlaceHoja ?? valor.urlHoja ?? detalles.enlaceHoja ?? detalles.urlHoja;
  return {
    id, tipo, alcance,
    fecha: fechaAlerta,
    hora: opcionalTexto(valor.hora, `alertas[${indice}].hora`),
    placa: opcionalTexto(valor.placa, `alertas[${indice}].placa`),
    empleado: opcionalTexto(valor.empleado, `alertas[${indice}].empleado`),
    descripcion: valor.descripcion === undefined || valor.descripcion === null ? ""
      : campoTexto(valor.descripcion, `alertas[${indice}].descripcion`),
    origen: opcionalTexto(valor.origen, `alertas[${indice}].origen`),
    detalles: structuredClone(detalles),
    repostajes: repostajes.map((ref, posicion) => {
      if (!objeto(ref)) throw new Error(`alertas[${indice}].repostajes[${posicion}] debe ser un objeto`);
      if (ref.fecha !== undefined && ref.fecha !== null) fecha(ref.fecha,
        `alertas[${indice}].repostajes[${posicion}].fecha`);
      return structuredClone(ref) as RepostajeNormalizado;
    }),
    repostajesAnteriores: repostajesAnteriores.map((ref, posicion) => {
      if (!objeto(ref)) throw new Error(`alertas[${indice}].repostajesAnteriores[${posicion}] debe ser un objeto`);
      if (ref.fecha !== undefined && ref.fecha !== null) fecha(ref.fecha,
        `alertas[${indice}].repostajesAnteriores[${posicion}].fecha`);
      return structuredClone(ref) as RepostajeNormalizado;
    }),
    enlaceHoja: opcionalTexto(enlaceHoja, `alertas[${indice}].enlaceHoja`),
    titulo: meta.titulo, color: [...meta.color] as ColorAlerta,
    icono: meta.icono,
    original, originales: [original],
  };
}

/** Normaliza una respuesta ya calculada; nunca consulta ni recalcula AlertasService. */
export function adaptarDatosReporte(entrada: unknown): DatosReportePDF {
  if (!objeto(entrada)) throw new Error("El resultado de alertas debe ser un objeto");
  if (!objeto(entrada.periodo)) throw new Error("Falta periodo en el resultado de alertas");
  const periodo = { inicio: fecha(entrada.periodo.inicio, "periodo.inicio"),
    fin: fecha(entrada.periodo.fin, "periodo.fin") };
  if (periodo.inicio > periodo.fin) throw new Error("periodo.inicio debe ser anterior o igual a periodo.fin");
  if (!objeto(entrada.resumen)) throw new Error("Falta resumen en el resultado de alertas");
  const resumen = { ...structuredClone(entrada.resumen),
    totalAlertas: numeroNoNegativo(entrada.resumen.totalAlertas, "resumen.totalAlertas"),
    totalVehiculosConAlertas: numeroNoNegativo(entrada.resumen.totalVehiculosConAlertas,
      "resumen.totalVehiculosConAlertas"),
    totalDiasConAlertas: numeroNoNegativo(entrada.resumen.totalDiasConAlertas,
      "resumen.totalDiasConAlertas") };
  if (entrada.calendario === undefined || entrada.calendario === null) {
    throw new Error("Falta calendario: no hay datos suficientes para construir la agenda completa");
  }
  const idsGlobales = new Map<string, EventoAgenda & Record<string, unknown>>();
  let calendario: CalendarioAdaptado;
  if (objeto(entrada.calendario) && Array.isArray(entrada.calendario.meses)) {
    if (entrada.calendario.meses.length === 0) throw new Error("calendario.meses no puede estar vacío");
    calendario = { ...structuredClone(entrada.calendario),
      meses: entrada.calendario.meses.map((mes, i) =>
        adaptarMes(mes, idsGlobales, `calendario.meses[${i}]`)) };
  } else calendario = adaptarMes(entrada.calendario, idsGlobales, "calendario");
  const alertasPorId = new Map<string, AlertaVisualNormalizada>();
  for (const [indice, valor] of arreglo(entrada.alertas, "alertas").entries()) {
    const alerta = adaptarAlerta(valor, indice);
    const existente = alertasPorId.get(alerta.id);
    if (existente) {
      existente.originales.push(alerta.original);
      existente.detalles = { ...existente.detalles, ...alerta.detalles };
      const referencias = new Map(existente.repostajes.map((ref, i) => [ref.idRegistro ?? `sin-id-${i}`, ref]));
      for (const [i, ref] of alerta.repostajes.entries()) {
        const clave = ref.idRegistro ?? `sin-id-duplicado-${i}`;
        if (!referencias.has(clave)) referencias.set(clave, ref);
      }
      existente.repostajes = [...referencias.values()];
      const anteriores = new Map((existente.repostajesAnteriores ?? []).map((ref, i) =>
        [ref.idRegistro ?? `sin-id-${i}`, ref]));
      for (const [i, ref] of (alerta.repostajesAnteriores ?? []).entries()) {
        const clave = ref.idRegistro ?? `sin-id-duplicado-${i}`;
        if (!anteriores.has(clave)) anteriores.set(clave, ref);
      }
      existente.repostajesAnteriores = [...anteriores.values()];
      if (!existente.enlaceHoja) existente.enlaceHoja = alerta.enlaceHoja;
    } else alertasPorId.set(alerta.id, alerta);
  }
  return {
    fechaGeneracion: campoTexto(entrada.fechaGeneracion, "fechaGeneracion"),
    periodo, resumen, calendario,
    alertas: [...alertasPorId.values()],
    erroresLectura: structuredClone(entrada.erroresLectura === undefined ? []
      : arreglo(entrada.erroresLectura, "erroresLectura")),
    erroresConciliacion: structuredClone(entrada.erroresConciliacion === undefined ? []
      : arreglo(entrada.erroresConciliacion, "erroresConciliacion")),
  };
}
