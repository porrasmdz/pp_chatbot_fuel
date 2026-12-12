import type { jsPDF } from "jspdf";
import type { AlertaVisualNormalizada, RepostajeNormalizado } from "./reporte-data-adapter.js";
import type { ColorAlerta, IconoAlerta } from "./alertas-visual-catalogo.js";
import type { Tabla } from "./reportes-pdf-service.js";

export type TemaAlertasVisual = {
  primario: ColorAlerta;
  secundario: ColorAlerta;
  linea: ColorAlerta;
  fuente: string;
};

export type OpcionesAlertasVisual = {
  alertas: readonly AlertaVisualNormalizada[];
  periodo: { inicio: string; fin: string };
  startY: number;
  marginX: number;
  contentWidth: number;
  enlaceHoja?: string;
  bottomY?: number;
  theme?: Partial<TemaAlertasVisual>;
  onNewPage?: () => number;
  onAlertTitle?: (titulo: string) => string;
  onTable?: (tabla: Tabla, startY: number, x: number, ancho: number) => ResultadoAlertasVisual;
};

export type ResultadoAlertasVisual = { endY: number; paginasAgregadas: number };

type LineaVisual = { texto: string; tipo: "descripcion" | "meta" | "dato" | "subtitulo" | "referencia" | "tabla" | "espacio" | "link";
  alto: number; tamano: number; tabla?: Tabla; valor?: string; url?: string };
type AlertaPresentacion = AlertaVisualNormalizada & {
  viernesAgrupados?: boolean; origenes?: string[];
  fotosObservadas?: AlertaVisualNormalizada[];
  reintentosMaximos?: AlertaVisualNormalizada[] };

const TEMA_PREDETERMINADO: TemaAlertasVisual = {
  primario: [29, 53, 87], secundario: [100, 116, 139], linea: [210, 220, 229], fuente: "helvetica",
};

const ETIQUETAS_DETALLE: Record<string, string> = {
  hora: "Hora", horas: "Horas", recargasAnteriores: "Recargas anteriores",
  numeroFactura: "Número de factura",
  valorRecarga: "Valor de recarga", promedioUltimas5: "Promedio de las cinco anteriores",
  limitePermitido: "Límite permitido", porcentajeExceso: "Exceso porcentual",
  horaInicioPermitida: "Inicio de jornada permitido", horaFinPermitida: "Fin de jornada permitido",
  cantidadRepostajes: "Cantidad de repostajes", kilometrajeInicial: "Kilometraje Limite Minimo",
  kilometrajeFinal: "Kilometraje Limite Maximo", kmRecorridos: "Recorrido",
  limiteMinimo: "Límite mínimo", limiteMaximo: "Límite máximo",
  periodoEvaluado: "Período evaluado", presupuestoConfigurado: "Presupuesto",
  presupuesto: "Presupuesto", gastoTotal: "Gasto total", excesoDolares: "Exceso",
  saldoDisponible: "Saldo disponible", desglosePorPlaca: "Desglose por vehículo",
  estadoValidador: "Estado del validador", primerRepostaje: "Primer repostaje",
  ultimoRepostaje: "Último repostaje", umbralPico: "Umbral de pico",
  tipoFoto: "Tipo de foto", nitidezPorcentaje: "Nitidez", contacto: "Contacto",
  observacion: "Observación",
};
const CLAVES_DINERO = new Set(["valorRecarga", "promedioUltimas5", "limitePermitido",
  "presupuestoConfigurado", "presupuesto", "gastoTotal", "excesoDolares", "saldoDisponible", "gasto"]);
const CLAVES_KM = new Set(["kilometrajeInicial", "kilometrajeFinal", "kmRecorridos",
  "limiteMinimo", "limiteMaximo", "kilometraje"]);

function etiquetaDetalle(clave: string): string {
  const conocida = ETIQUETAS_DETALLE[clave];
  if (conocida) return conocida;
  const legible = clave.replace(/([a-z\d])([A-Z])/g, "$1 $2").replaceAll("_", " ").trim();
  return legible ? legible[0].toUpperCase() + legible.slice(1) : clave;
}

function dinero(valor: number): string {
  return `$${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valor)}`;
}

function fechaVisible(valor: string): string {
  return valor.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3/$2/$1");
}

function horaVisible(valor: string | null | undefined): string {
  if (!valor) return "";
  const partes = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(valor);
  return partes ? `${partes[1].padStart(2, "0")}:${partes[2]}` : valor;
}

function valorDetalle(clave: string, valor: unknown): string {
  if (valor === null || valor === undefined) return "No informado";
  if (typeof valor === "number") {
    if (clave === "nitidezPorcentaje") return `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(valor)} %`;
    if (CLAVES_DINERO.has(clave)) return dinero(valor);
    if (CLAVES_KM.has(clave)) return `${new Intl.NumberFormat("es-ES").format(valor)} km`;
    if (clave === "porcentajeExceso") return `${new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 }).format(valor)} %`;
    return new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 }).format(valor);
  }
  if (Array.isArray(valor)) return valor.map((item) => fechaVisible(String(item))).join(", ");
  if (typeof valor === "object") {
    const objeto = valor as Record<string, unknown>;
    if (typeof objeto.inicio === "string" && typeof objeto.fin === "string") {
      return `${fechaVisible(objeto.inicio)} a ${fechaVisible(objeto.fin)}`;
    }
    if (typeof objeto.fecha === "string") return [fechaVisible(objeto.fecha),
      typeof objeto.hora === "string" ? horaVisible(objeto.hora) : null].filter(Boolean).join(" · ");
    return fechaVisible(JSON.stringify(valor));
  }
  if (clave.startsWith("hora") && typeof valor === "string") return horaVisible(valor);
  return fechaVisible(String(valor));
}

function tablaRepostajes(refs: readonly RepostajeNormalizado[], mostrarEmpleado = false): Tabla {
  return {
    encabezados: ["Fecha y hora", mostrarEmpleado ? "Placa / empleado" : "Placa",
      "Estación", "Factura", "Valor", "Kilometraje"],
    filas: refs.map((ref) => [
      [ref.fecha ? fechaVisible(ref.fecha) : null, horaVisible(ref.hora)].filter(Boolean).join(" "),
      mostrarEmpleado && typeof ref.empleado === "string" && ref.empleado
        ? `${ref.placa ?? ""}\n${ref.empleado}` : ref.placa ?? "",
      ref.estacion ?? "", ref.numeroFactura ?? "",
      typeof ref.valorRecarga === "number" ? dinero(ref.valorRecarga) : "",
      typeof ref.kilometraje === "number" ? valorDetalle("kilometraje", ref.kilometraje) : "",
    ]),
    mostrarLeyenda: false, indexable: false,
    paddingCelda: 1, altoMinimoFila: 6,
    estilo: { tamano: 6.8 }, estiloEncabezado: { tamano: 6.8 },
  };
}

function agruparRepostajesViernes(alertas: readonly AlertaVisualNormalizada[]): AlertaPresentacion[] {
  const viernes = alertas.filter(alerta => alerta.tipo === "REPOSTAJE_VIERNES");
  if (viernes.length < 2) return [...alertas];
  const vistos = new Set<string>();
  const repostajes: RepostajeNormalizado[] = [];
  for (const alerta of viernes) {
    const referencias = alerta.repostajes.length ? alerta.repostajes
      : [{ fecha: alerta.fecha ?? undefined, hora: alerta.hora, placa: alerta.placa ?? undefined }];
    for (const ref of referencias) {
      if (ref.idRegistro && vistos.has(ref.idRegistro)) continue;
      if (ref.idRegistro) vistos.add(ref.idRegistro);
      repostajes.push({ ...ref, empleado: alerta.empleado ?? ref.empleado });
    }
  }
  const primero = viernes[0];
  const origenes = [...new Set(viernes.map(alerta => alerta.origen).filter((origen): origen is string => Boolean(origen)))];
  const agrupada: AlertaPresentacion = { ...primero, viernesAgrupados: true,
    fecha: null, hora: null, placa: null, empleado: null,
    descripcion: `${repostajes.length} repostajes registrados en viernes durante el período.`,
    origen: origenes[0] ?? null, origenes,
    detalles: {}, repostajes,
    enlaceHoja: viernes.find(alerta => alerta.enlaceHoja)?.enlaceHoja ?? primero.enlaceHoja,
    originales: viernes.flatMap(alerta => alerta.originales),
  };
  let agregado = false;
  return alertas.flatMap(alerta => {
    if (alerta.tipo !== "REPOSTAJE_VIERNES") return [alerta];
    if (agregado) return [];
    agregado = true;
    return [agrupada];
  });
}

function agruparFotosObservadas(alertas: readonly AlertaPresentacion[]): AlertaPresentacion[] {
  const fotos = alertas.filter(alerta => alerta.tipo === "FOTO_OBSERVADA");
  if (!fotos.length) return [...alertas];
  const primero = fotos[0];
  const agrupada: AlertaPresentacion = { ...primero,
    fecha: null, hora: null, placa: null, empleado: null,
    descripcion: `${fotos.length} foto${fotos.length === 1 ? "" : "s"} con observaciones durante el período.`,
    detalles: {}, repostajes: [], fotosObservadas: fotos,
    originales: fotos.flatMap(alerta => alerta.originales),
  };
  let agregado = false;
  return alertas.flatMap(alerta => {
    if (alerta.tipo !== "FOTO_OBSERVADA") return [alerta];
    if (agregado) return [];
    agregado = true;
    return [agrupada];
  });
}

function agruparReintentosMaximos(alertas: readonly AlertaPresentacion[]): AlertaPresentacion[] {
  const reintentos = alertas.filter(alerta => alerta.tipo === "REINTENTOS_MAX");
  if (!reintentos.length) return [...alertas];
  const primero = reintentos[0];
  const agrupada: AlertaPresentacion = { ...primero,
    fecha: null, hora: null, placa: null, empleado: null,
    descripcion: `${reintentos.length} aclaración${reintentos.length === 1 ? "" : "es"} sin validar durante el período. Requieren revisión manual.`,
    detalles: {}, repostajes: [], reintentosMaximos: reintentos,
    originales: reintentos.flatMap(alerta => alerta.originales),
  };
  let agregado = false;
  return alertas.flatMap(alerta => {
    if (alerta.tipo !== "REINTENTOS_MAX") return [alerta];
    if (agregado) return [];
    agregado = true;
    return [agrupada];
  });
}

function tablaReintentosMaximos(reintentos: readonly AlertaVisualNormalizada[]): Tabla {
  const ordenados = [...reintentos].sort((a, b) =>
    String(a.fecha ?? "").localeCompare(String(b.fecha ?? ""))
    || String(a.hora ?? "").localeCompare(String(b.hora ?? "")) || a.id.localeCompare(b.id));
  return { encabezados: ["Fecha y hora", "Contacto", "Último error enviado"],
    filas: ordenados.map(alerta => [
      [alerta.fecha ? fechaVisible(alerta.fecha) : null, horaVisible(alerta.hora)].filter(Boolean).join(" "),
      String(alerta.detalles.contacto ?? ""),
      String(alerta.detalles.ultimoErrorEnviado ?? ""),
    ]), mostrarLeyenda: false, indexable: false,
    paddingCelda: 0.8, altoMinimoFila: 5.5,
    estilo: { tamano: 6.8 }, estiloEncabezado: { tamano: 6.8 } };
}

function tablaFotosObservadas(fotos: readonly AlertaVisualNormalizada[]): Tabla {
  const ordenadas = [...fotos].sort((a, b) =>
    String(a.fecha ?? "").localeCompare(String(b.fecha ?? ""))
    || String(a.hora ?? "").localeCompare(String(b.hora ?? "")) || a.id.localeCompare(b.id));
  return { encabezados: ["Fecha y hora", "Tipo de foto", "Nitidez", "Contacto", "Observación"],
    filas: ordenadas.map(foto => [
      [foto.fecha ? fechaVisible(foto.fecha) : null, horaVisible(foto.hora)].filter(Boolean).join(" "),
      String(foto.detalles.tipoFoto ?? ""),
      foto.detalles.nitidezPorcentaje === undefined ? ""
        : valorDetalle("nitidezPorcentaje", foto.detalles.nitidezPorcentaje),
      String(foto.detalles.contacto ?? ""), String(foto.detalles.observacion ?? ""),
    ]), mostrarLeyenda: false, indexable: false,
    paddingCelda: 0.8, altoMinimoFila: 5.5,
    estilo: { tamano: 6.8 }, estiloEncabezado: { tamano: 6.8 } };
}

function tablaDatos(filas: string[][]): Tabla {
  return { encabezados: ["Dato", "Valor"], filas,
    mostrarLeyenda: false, indexable: false,
    paddingCelda: 1, altoMinimoFila: 6,
    estilo: { tamano: 7.5 }, estiloEncabezado: { tamano: 7.5 } };
}

function tablaDesglose(desglose: Record<string, unknown>): Tabla {
  return { encabezados: ["Placa", "Gasto", "Repostajes"],
    filas: Object.entries(desglose).map(([placa, item]) => {
      const datos = item && typeof item === "object" && !Array.isArray(item)
        ? item as Record<string, unknown> : {};
      return [placa,
        typeof datos.gasto === "number" ? dinero(datos.gasto) : "No informado",
        datos.cantidadRepostajes === undefined ? "No informado"
          : valorDetalle("cantidadRepostajes", datos.cantidadRepostajes)];
    }),
    mostrarLeyenda: false, indexable: false,
    paddingCelda: 1, altoMinimoFila: 6,
    estilo: { tamano: 7.5 }, estiloEncabezado: { tamano: 7.5 } };
}

function altoFilaTabla(doc: jsPDF, tabla: Tabla, fila: readonly (string | number)[], ancho: number,
  fuente: string, encabezado: boolean): number {
  const padding = tabla.paddingCelda ?? 2;
  const tamano = (encabezado ? tabla.estiloEncabezado?.tamano : tabla.estilo?.tamano) ?? 7.5;
  doc.setFont(fuente, encabezado ? "bold" : "normal");
  doc.setFontSize(tamano);
  const anchoCelda = ancho / tabla.encabezados.length - 2 * padding;
  const altoLinea = tamano * 25.4 / 72 * 1.4;
  const altoMinimo = tabla.altoMinimoFila ?? 8;
  const lineas = Math.max(...fila.map((celda) =>
    (doc.splitTextToSize(String(celda), anchoCelda) as string[]).length));
  return Math.max(altoMinimo, lineas * altoLinea + 2 * padding);
}

function altoTabla(doc: jsPDF, tabla: Tabla, ancho: number, fuente: string): number {
  return altoFilaTabla(doc, tabla, tabla.encabezados, ancho, fuente, true)
    + tabla.filas.reduce((total, fila) => total + altoFilaTabla(doc, tabla, fila, ancho, fuente, false), 0);
}

/** Dibuja incidencias normalizadas sin consultar fuentes de datos ni crear el PDF. */
export class AlertasVisualPDF {
  static render(doc: jsPDF, opciones: OpcionesAlertasVisual): ResultadoAlertasVisual {
    const tema = { ...TEMA_PREDETERMINADO, ...opciones.theme };
    const bottomY = opciones.bottomY ?? doc.internal.pageSize.getHeight() - 16;
    if (opciones.contentWidth < 75 || bottomY - opciones.startY < 30) {
      throw new Error("Área insuficiente para las alertas visuales");
    }
    let y = opciones.startY;
    let paginasAgregadas = 0;
    const nuevaPagina = () => {
      y = opciones.onNewPage ? opciones.onNewPage() : (doc.addPage(), opciones.startY);
      paginasAgregadas++;
    };
    AlertasVisualPDF.dibujarPeriodo(doc, opciones.marginX, y, opciones.contentWidth, opciones.periodo, tema);
    y += 13;

    if (opciones.alertas.length === 0) {
      if (y + 22 > bottomY) nuevaPagina();
      doc.setDrawColor(...tema.linea);
      doc.setLineWidth(0.2);
      doc.line(opciones.marginX, y, opciones.marginX + opciones.contentWidth, y);
      doc.setFont(tema.fuente, "normal");
      doc.setFontSize(10);
      doc.setTextColor(...tema.secundario);
      doc.text("Sin incidencias en el período consultado", opciones.marginX + 3, y + 10);
      return { endY: y + 18, paginasAgregadas };
    }

    const ordenColor = (alerta: AlertaVisualNormalizada) =>
      alerta.color[0] === 177 && alerta.color[1] === 56 ? 0
        : alerta.color[0] === 178 && alerta.color[1] === 132 ? 1 : 2;
    const alertasOrdenadas = agruparReintentosMaximos(agruparFotosObservadas(agruparRepostajesViernes(opciones.alertas)))
      .map((alerta, indice) => ({ alerta, indice }))
      .sort((a, b) => ordenColor(a.alerta) - ordenColor(b.alerta) || a.indice - b.indice);
    for (const { alerta } of alertasOrdenadas) {
      const lineas = AlertasVisualPDF.prepararLineas(doc, alerta, opciones.contentWidth - 18,
        tema, opciones.enlaceHoja);
      const altoTotal = 14 + lineas.reduce((suma, linea) => suma + linea.alto, 0) + 6;
      const capacidadPagina = bottomY - opciones.startY - 13;
      if (altoTotal <= capacidadPagina && y + altoTotal > bottomY) nuevaPagina();
      if (y + Math.min(altoTotal, 38) > bottomY) nuevaPagina();
      const titulo = opciones.onAlertTitle?.(alerta.titulo) ?? alerta.titulo;
      AlertasVisualPDF.dibujarCabecera(doc, alerta, opciones.marginX, y, opciones.contentWidth, tema, false, titulo);
      y += 14;
      for (const [indice, linea] of lineas.entries()) {
        const siguiente = lineas[indice + 1];
        const reservaSubtitulo = linea.tipo === "subtitulo" && siguiente?.tipo === "tabla"
          ? Math.min(siguiente.alto, bottomY - opciones.startY - 18) : 0;
        if (y + linea.alto + reservaSubtitulo + 3 > bottomY) {
          nuevaPagina();
          AlertasVisualPDF.dibujarCabecera(doc, alerta, opciones.marginX, y, opciones.contentWidth, tema, true, titulo);
          y += 14;
        }
        if (linea.tipo === "tabla" && linea.tabla) {
          y += 4;
          const resultadoTabla = opciones.onTable
            ? opciones.onTable(linea.tabla, y, opciones.marginX + 15, opciones.contentWidth - 18)
            : AlertasVisualPDF.dibujarTablaRepostaje(doc, linea.tabla, opciones.marginX + 15,
              y, opciones.contentWidth - 18, bottomY, tema, () => {
                nuevaPagina();
                AlertasVisualPDF.dibujarCabecera(doc, alerta, opciones.marginX, y,
                  opciones.contentWidth, tema, true, titulo);
                y += 14;
                return y;
              });
          y = resultadoTabla.endY;
          paginasAgregadas += resultadoTabla.paginasAgregadas;
          continue;
        }
        if (linea.tipo === "espacio") { y += linea.alto; continue; }
        y += linea.alto;
        AlertasVisualPDF.dibujarLinea(doc, linea, opciones.marginX + 15, y, tema,
          opciones.contentWidth - 18);
      }
      y += 5;
      doc.setDrawColor(...tema.linea);
      doc.setLineWidth(0.18);
      doc.line(opciones.marginX + 15, y, opciones.marginX + opciones.contentWidth, y);
      y += 2;
    }
    return { endY: Math.min(y, bottomY), paginasAgregadas };
  }

  private static dibujarPeriodo(doc: jsPDF, x: number, y: number, ancho: number,
    periodo: OpcionesAlertasVisual["periodo"], tema: TemaAlertasVisual): void {
    doc.setFont(tema.fuente, "bold");
    doc.setFontSize(9);
    doc.setTextColor(...tema.primario);
    doc.text(`INCIDENCIAS · ${fechaVisible(periodo.inicio)} A ${fechaVisible(periodo.fin)}`, x, y + 5);
    doc.setDrawColor(...tema.linea);
    doc.setLineWidth(0.18);
    doc.line(x, y + 8, x + ancho, y + 8);
  }

  private static prepararLineas(doc: jsPDF, alerta: AlertaPresentacion,
    ancho: number, tema: TemaAlertasVisual, enlaceGeneral?: string): LineaVisual[] {
    const lineas: LineaVisual[] = [];
    const agregar = (texto: string, tipo: LineaVisual["tipo"], tamano = 8.5, alto = 4.5) => {
      if (tipo === "subtitulo") lineas.push({ texto: "", tipo: "espacio", alto: 1.5, tamano: 0 });
      doc.setFont(tema.fuente, tipo === "subtitulo" ? "bold" : "normal");
      doc.setFontSize(tamano);
      for (const fragmento of doc.splitTextToSize(texto, ancho) as string[]) {
        lineas.push({ texto: fragmento, tipo, alto, tamano });
      }
    };
    if (alerta.descripcion.trim()) agregar(fechaVisible(alerta.descripcion), "descripcion", 9, 5);
    const contexto = [alerta.fecha ? fechaVisible(alerta.fecha) : null,
      horaVisible(alerta.hora), alerta.placa, alerta.empleado].filter(Boolean).join("  ·  ");
    if (contexto) agregar(contexto, "meta");
    if (!alerta.fecha && alerta.alcance === "GLOBAL") agregar("Alcance: global", "meta");
    if (alerta.fotosObservadas) {
      const tabla = tablaFotosObservadas(alerta.fotosObservadas);
      lineas.push({ texto: "", tipo: "tabla", alto: altoTabla(doc, tabla, ancho, tema.fuente) + 4,
        tamano: 6.8, tabla });
    }
    if (alerta.reintentosMaximos) {
      const tabla = tablaReintentosMaximos(alerta.reintentosMaximos);
      lineas.push({ texto: "", tipo: "tabla", alto: altoTabla(doc, tabla, ancho, tema.fuente) + 4,
        tamano: 6.8, tabla });
    }
    const primero = alerta.repostajes[0];
    if (alerta.repostajes.length === 1 && primero) {
      agregar("REPOSTAJE VINCULADO", "subtitulo", 7.5, 5.5);
      const tabla = tablaRepostajes([primero]);
      lineas.push({ texto: "", tipo: "tabla", alto: altoTabla(doc, tabla, ancho, tema.fuente) + 4,
        tamano: 7.5, tabla });
    }
    if (alerta.repostajes.length > 1) {
      agregar(alerta.viernesAgrupados
        ? `REPOSTAJES EN VIERNES (${alerta.repostajes.length})`
        : `REPOSTAJES INVOLUCRADOS (${alerta.repostajes.length})`, "subtitulo", 7.5, 5.5);
      const refs = [...alerta.repostajes].sort((a, b) =>
        String(a.fecha ?? "").localeCompare(String(b.fecha ?? ""))
        || String(a.hora ?? "").localeCompare(String(b.hora ?? "")));
      const tabla = tablaRepostajes(refs, alerta.viernesAgrupados === true);
      lineas.push({ texto: "", tipo: "tabla", alto: altoTabla(doc, tabla, ancho, tema.fuente) + 4,
        tamano: 6.8, tabla });
    }
    if (alerta.tipo === "PICO_RECARGA" && alerta.repostajesAnteriores?.length) {
      agregar("CINCO REPOSTAJES ANTERIORES", "subtitulo", 7.5, 5.5);
      const refs = [...alerta.repostajesAnteriores].sort((a, b) =>
        String(a.fecha ?? "").localeCompare(String(b.fecha ?? ""))
        || String(a.hora ?? "").localeCompare(String(b.hora ?? "")));
      const tabla = tablaRepostajes(refs);
      lineas.push({ texto: "", tipo: "tabla", alto: altoTabla(doc, tabla, ancho, tema.fuente) + 4,
        tamano: 6.8, tabla });
    }
    const desglose = alerta.detalles.desglosePorPlaca;
    if (desglose && typeof desglose === "object" && !Array.isArray(desglose)
      && Object.keys(desglose).length) {
      agregar("DESGLOSE POR VEHÍCULO", "subtitulo", 7.5, 5.5);
      const tabla = tablaDesglose(desglose as Record<string, unknown>);
      lineas.push({ texto: "", tipo: "tabla", alto: altoTabla(doc, tabla, ancho, tema.fuente) + 4,
        tamano: 7.5, tabla });
    }
    const detalles = Object.entries(alerta.detalles).filter(([clave, valor]) =>
      !(clave === "referenciasRegistros" && alerta.repostajes.length > 0)
      && !["repostajesAnteriores", "enlaceHoja", "urlHoja", "desglosePorPlaca"].includes(clave)
      && !(clave === "presupuestoConfigurado" && valor === alerta.detalles.presupuesto)
      && !(alerta.tipo === "KILOMETRAJE_EXCEDIDO"
        && (clave === "limiteMinimo" || clave === "limiteMaximo")));
    if (detalles.length) {
      agregar("DATOS DE RESPALDO", "subtitulo", 7.5, 5.5);
      const tabla = tablaDatos(detalles.map(([clave, valor]) => [
        clave === "presupuestoConfigurado" && alerta.detalles.presupuesto !== undefined
          ? "Presupuesto configurado" : etiquetaDetalle(clave), valorDetalle(clave, valor)]));
      lineas.push({ texto: "", tipo: "tabla", alto: altoTabla(doc, tabla, ancho, tema.fuente) + 4,
        tamano: 7.5, tabla });
    }
    if (alerta.origen) {
      agregar("FUENTE", "subtitulo", 7.5, 5.5);
      for (const origen of alerta.origenes ?? [alerta.origen]) {
        agregar(`Hoja de Excel - ${origen}`, "meta", 7.5, 4.5);
      }
      const enlace = alerta.enlaceHoja || enlaceGeneral;
      if (enlace && /^https?:\/\//i.test(enlace)) lineas.push({
        texto: "Abrir archivo de Excel", tipo: "link", alto: 4.5, tamano: 7.5, url: enlace,
      });
    }
    return lineas;
  }

  private static dibujarCabecera(doc: jsPDF, alerta: AlertaVisualNormalizada,
    x: number, y: number, ancho: number, tema: TemaAlertasVisual, continuacion: boolean,
    titulo = alerta.titulo): void {
    doc.setFillColor(...alerta.color);
    doc.rect(x, y, 1.2, 11, "F");
    AlertasVisualPDF.dibujarIcono(doc, alerta.icono, x + 6, y + 5.3, alerta.color);
    doc.setFont(tema.fuente, "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...tema.primario);
    doc.text(`${titulo}${continuacion ? " (continuación)" : ""}`, x + 15, y + 6.5);
  }

  private static dibujarLinea(doc: jsPDF, linea: LineaVisual,
    x: number, y: number, tema: TemaAlertasVisual, ancho: number): void {
    doc.setFont(tema.fuente, linea.tipo === "subtitulo" ? "bold" : "normal");
    doc.setFontSize(linea.tamano);
    doc.setTextColor(...(linea.tipo === "subtitulo" ? tema.primario
      : linea.tipo === "link" ? [45, 102, 158] as ColorAlerta : tema.secundario));
    doc.text(linea.texto, x + (linea.tipo === "referencia" ? 2 : 0), y);
    if (linea.url) doc.link(x, y - 3, doc.getTextWidth(linea.texto), 4, { url: linea.url });
    if (linea.tipo === "dato" && linea.valor) doc.text(linea.valor, x + ancho * 0.55, y);
  }

  private static dibujarTablaRepostaje(doc: jsPDF, tabla: Tabla, x: number, y: number,
    ancho: number, bottomY: number, tema: TemaAlertasVisual,
    nuevaPagina: () => number): ResultadoAlertasVisual {
    const anchoCelda = ancho / tabla.encabezados.length;
    const padding = tabla.paddingCelda ?? 2;
    const tamano = tabla.estilo?.tamano ?? 7.5;
    const altoLinea = tamano * 25.4 / 72 * 1.4;
    const filas = [tabla.encabezados, ...tabla.filas.map((fila) => fila.map(String))];
    let yFila = y;
    const dibujar = (fila: string[], encabezado: boolean) => {
      const altoFila = altoFilaTabla(doc, tabla, fila, ancho, tema.fuente, encabezado);
      doc.setFont(tema.fuente, encabezado ? "bold" : "normal");
      doc.setFontSize(tamano);
      for (const [indiceCelda, celda] of fila.entries()) {
        const xCelda = x + indiceCelda * anchoCelda;
        doc.setFillColor(...(encabezado ? [232, 239, 247] as ColorAlerta
          : [255, 255, 255] as ColorAlerta));
        doc.setDrawColor(...tema.linea);
        doc.setLineWidth(0.15);
        doc.rect(xCelda, yFila, anchoCelda, altoFila, "FD");
        doc.setTextColor(...tema.secundario);
        const lineas = doc.splitTextToSize(celda, anchoCelda - 2 * padding) as string[];
        for (const [indice, texto] of lineas.entries()) doc.text(texto, xCelda + padding,
          yFila + padding + (indice + 1) * altoLinea);
      }
      yFila += altoFila;
    };
    for (const [indiceFila, fila] of filas.entries()) {
      const encabezado = indiceFila === 0;
      const altoFila = altoFilaTabla(doc, tabla, fila, ancho, tema.fuente, encabezado);
      if (!encabezado && yFila + altoFila > bottomY) {
        yFila = nuevaPagina();
        dibujar(tabla.encabezados, true);
      }
      dibujar(fila, encabezado);
    }
    return { endY: yFila, paginasAgregadas: 0 };
  }

  private static dibujarIcono(doc: jsPDF, icono: IconoAlerta, x: number, y: number,
    color: ColorAlerta): void {
    doc.setDrawColor(...color);
    doc.setFillColor(...color);
    doc.setLineWidth(0.45);
    if (icono === "calendario") {
      doc.rect(x - 3.5, y - 3, 7, 6.5);
      doc.line(x - 3.5, y - 1.2, x + 3.5, y - 1.2);
      doc.line(x - 1.8, y - 3.8, x - 1.8, y - 2.2);
      doc.line(x + 1.8, y - 3.8, x + 1.8, y - 2.2);
      doc.circle(x - 1.4, y + 0.6, 0.35, "F");
      doc.circle(x + 1.2, y + 0.6, 0.35, "F");
    } else if (icono === "reloj") {
      doc.circle(x, y, 3.5);
      doc.line(x, y, x, y - 2.1);
      doc.line(x, y, x + 1.8, y + 0.8);
    } else if (icono === "repeticion") {
      doc.line(x - 3.2, y - 1.7, x + 2.3, y - 1.7);
      doc.line(x + 2.3, y - 1.7, x + 1.2, y - 2.7);
      doc.line(x + 2.3, y - 1.7, x + 1.2, y - 0.7);
      doc.line(x + 3.2, y + 1.7, x - 2.3, y + 1.7);
      doc.line(x - 2.3, y + 1.7, x - 1.2, y + 0.7);
      doc.line(x - 2.3, y + 1.7, x - 1.2, y + 2.7);
    } else if (icono === "tendencia") {
      doc.line(x - 3.2, y + 2.8, x - 1, y + 0.9);
      doc.line(x - 1, y + 0.9, x + 0.5, y + 1.4);
      doc.line(x + 0.5, y + 1.4, x + 3.1, y - 2.4);
      doc.line(x + 3.1, y - 2.4, x + 1.3, y - 2.1);
      doc.line(x + 3.1, y - 2.4, x + 3, y - 0.6);
    } else if (icono === "velocimetro") {
      doc.circle(x, y, 3.5);
      doc.circle(x, y, 0.55, "F");
      doc.line(x, y, x + 2.4, y - 2);
      doc.line(x - 2.5, y + 1.8, x - 1.8, y + 1.3);
    } else if (icono === "foto") {
      doc.rect(x - 3.5, y - 2.8, 7, 5.6);
      doc.circle(x + 1.6, y - 1.1, 0.55);
      doc.line(x - 2.8, y + 1.9, x - 0.8, y - 0.4);
      doc.line(x - 0.8, y - 0.4, x + 0.7, y + 1.3);
      doc.line(x + 0.7, y + 1.3, x + 1.4, y + 0.5);
      doc.line(x + 1.4, y + 0.5, x + 2.7, y + 1.9);
    } else {
      doc.rect(x - 3.1, y - 3.4, 6.2, 6.8);
      doc.line(x - 1.8, y - 1.6, x + 1.8, y - 1.6);
      doc.line(x - 1.8, y, x + 1.8, y);
      doc.line(x - 1.8, y + 1.6, x + 0.8, y + 1.6);
    }
  }
}
