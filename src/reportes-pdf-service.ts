import { jsPDF } from "jspdf";
import { Chart, registerables, type ChartConfiguration } from "chart.js";
import { createCanvas } from "@napi-rs/canvas";
import { CalendarioAgendaPDF, ALTO_MINICALENDARIO, type DatosCalendarioAgenda } from "./calendario-agenda-pdf.js";
import { AlertasVisualPDF } from "./alertas-visual-pdf.js";
import { IndicadoresCombustiblePDF } from "./indicadores-combustible-pdf.js";
import type { DatosIndicadoresCombustible } from "./indicadores-combustible-service.js";
import type { AlertaVisualNormalizada } from "./reporte-data-adapter.js";

Chart.register(...registerables);

export type Padding = { arriba: number; derecha: number; abajo: number; izquierda: number };
export type ColorTexto = [number, number, number];
export type OrientacionTexto = "izquierda" | "centro" | "derecha";
export type EstiloTexto = { color?: ColorTexto; fuente?: string; tamano?: number; orientacion?: OrientacionTexto };

export type Config = {
  pagina: { formato: "a4" | "letter"; margen: number };
  caratula: { titulo: string; fechaEmision: string; alineacion: "centro" | "izquierda";
    subtitulo: string; etiquetaPeriodo: string; lineasPeriodo: string[];
    etiquetaAdicional: string; lineasAdicionales: string[] };
  indices: { titulo: string; tituloTablas: string; tituloFiguras: string; altoFila: number; espacioGrupo: number };
  encabezado: { alto: number; padding: Padding };
  contenido: { padding: Padding };
  piePagina: { alto: number; padding: Padding };
  tituloSeccion: { numeracion: "letras" | "arabigos" | "romanos"; espacioAntes: number; espacioDespues: number };
  tabla: { paddingCelda: number; altoMinimoFila: number; espacioLeyenda: number };
  imagen: { espacioLeyenda: number };
  row: { espacio: number; espacioLeyenda: number };
  agenda: { linea: ColorTexto; fondoSuave: ColorTexto; alerta: ColorTexto; hoy: ColorTexto };
  colores: { encabezado: ColorTexto; subtitulo: ColorTexto; cuerpo: ColorTexto; piePagina: ColorTexto;
    tituloSeccion: ColorTexto; tabla: ColorTexto; leyenda: ColorTexto };
  orientacionTexto: OrientacionTexto;
  orientacionLeyenda: OrientacionTexto;
  fuente: {
    familia: string;
    titulo: number;
    subtitulo: number;
    cuerpo: number;
    piePagina: number;
    tituloSeccion: number;
    tabla: number;
    leyenda: number;
    interlineado: number;
  };
};

export type ConfigEntrada = {
  pagina?: Partial<Config["pagina"]>;
  caratula?: Partial<Config["caratula"]>;
  indices?: Partial<Config["indices"]>;
  encabezado?: { alto?: number; padding?: Partial<Padding> };
  contenido?: { padding?: Partial<Padding> };
  piePagina?: { alto?: number; padding?: Partial<Padding> };
  tituloSeccion?: Partial<Config["tituloSeccion"]>;
  tabla?: Partial<Config["tabla"]>;
  imagen?: Partial<Config["imagen"]>;
  row?: Partial<Config["row"]>;
  agenda?: Partial<Config["agenda"]>;
  colores?: Partial<Config["colores"]>;
  orientacionTexto?: OrientacionTexto;
  orientacionLeyenda?: OrientacionTexto;
  fuente?: Partial<Config["fuente"]>;
};

const CONFIG_PREDETERMINADA: Config = {
  pagina: { formato: "a4", margen: 16 },
  caratula: { titulo: "Reporte", fechaEmision: "", alineacion: "centro",
    subtitulo: "", etiquetaPeriodo: "", lineasPeriodo: [],
    etiquetaAdicional: "", lineasAdicionales: [] },
  indices: { titulo: "Tabla de Contenidos", tituloTablas: "Índice de Tablas",
    tituloFiguras: "Índice de Figuras", altoFila: 6, espacioGrupo: 5 },
  encabezado: { alto: 22, padding: { arriba: 0, derecha: 6, abajo: 0, izquierda: 6 } },
  contenido: { padding: { arriba: 8, derecha: 6, abajo: 8, izquierda: 6 } },
  piePagina: { alto: 8, padding: { arriba: 0, derecha: 6, abajo: 0, izquierda: 6 } },
  tituloSeccion: { numeracion: "letras", espacioAntes: 5, espacioDespues: 4 },
  tabla: { paddingCelda: 2, altoMinimoFila: 8, espacioLeyenda: 4 },
  imagen: { espacioLeyenda: 4 },
  row: { espacio: 5, espacioLeyenda: 4 },
  agenda: { linea: [207, 217, 225], fondoSuave: [246, 249, 251],
    alerta: [188, 111, 45], hoy: [177, 56, 61] },
  colores: { encabezado: [29, 53, 87], subtitulo: [100, 116, 139], cuerpo: [38, 48, 59],
    piePagina: [100, 116, 139], tituloSeccion: [29, 53, 87], tabla: [38, 48, 59],
    leyenda: [100, 116, 139] },
  orientacionTexto: "izquierda",
  orientacionLeyenda: "centro",
  fuente: { familia: "helvetica", titulo: 16, subtitulo: 9, cuerpo: 10, piePagina: 8,
    tituloSeccion: 13, tabla: 9, leyenda: 8, interlineado: 1.4 },
};

export type Encabezado = { titulo: string; subtitulo?: string; estilo?: EstiloTexto; estiloSubtitulo?: EstiloTexto };
export type PiePagina = { texto?: string; numeracion?: boolean; estilo?: EstiloTexto };
export type OpcionesTitulo = EstiloTexto & { indexable?: boolean };
export type Tabla = { encabezados: string[]; filas: (string | number)[][]; leyenda?: string;
  mostrarLeyenda?: boolean; orientacionLeyenda?: OrientacionTexto; indexable?: boolean;
  paddingCelda?: number; altoMinimoFila?: number;
  estilo?: EstiloTexto; estiloEncabezado?: EstiloTexto; estiloLeyenda?: EstiloTexto };
export type Imagen = { datos: string | Uint8Array; formato: "PNG" | "JPEG"; leyenda?: string;
  mostrarLeyenda?: boolean; orientacionLeyenda?: OrientacionTexto; indexable?: boolean;
  estilo?: EstiloTexto; estiloLeyenda?: EstiloTexto };
export type Grafico = Omit<Imagen, "datos" | "formato"> & {
  configuracion: ChartConfiguration; anchoPx?: number; altoPx?: number;
};
export type ElementoRow = ({ tipo: "texto"; texto: string; estilo?: EstiloTexto })
  | ({ tipo: "tabla" } & Tabla) | ({ tipo: "imagen" } & Imagen)
  | ({ tipo: "grafico" } & Grafico);
type ElementoDibujable = Exclude<ElementoRow, { tipo: "grafico" }>;
export type Row = { elementos: ElementoRow[]; espacio?: number; leyenda?: string;
  mostrarLeyenda?: boolean; orientacionLeyenda?: OrientacionTexto; indexable?: boolean;
  estilo?: EstiloTexto; estiloLeyenda?: EstiloTexto };

type EstiloResuelto = { color: ColorTexto; fuente: string; tamano: number; orientacion: OrientacionTexto };
type EntradaIndice = { tipo: "titulo" | "subtitulo" | "tabla" | "figura" | "row"; texto: string; pagina: number };

/** Arma reportes de texto paginados. Las medidas de Config se expresan en mm y pt para la fuente. */
export class ReportesPdfService {
  readonly config: Config;
  private readonly pdf: jsPDF;
  private encabezado?: Encabezado;
  private piePagina: PiePagina = { numeracion: true };
  private yContenido: number;
  private contenidoIniciado = false;
  private finalizado = false;
  private numeroTitulo = 0;
  private numeroSubtitulo = 0;
  private numeroTabla = 0;
  private numeroFigura = 0;
  private numeroSeccion = 0;
  private readonly entradasIndice: EntradaIndice[] = [];
  private readonly tituloCaratulaExplicito: boolean;

  constructor(config: ConfigEntrada = {}) {
    this.tituloCaratulaExplicito = config.caratula?.titulo !== undefined;
    this.config = {
      pagina: { ...CONFIG_PREDETERMINADA.pagina, ...config.pagina },
      caratula: { titulo: config.caratula?.titulo ?? CONFIG_PREDETERMINADA.caratula.titulo,
        fechaEmision: config.caratula?.fechaEmision ?? new Date().toLocaleDateString("es-EC"),
        alineacion: config.caratula?.alineacion ?? CONFIG_PREDETERMINADA.caratula.alineacion,
        subtitulo: config.caratula?.subtitulo ?? "",
        etiquetaPeriodo: config.caratula?.etiquetaPeriodo ?? "",
        lineasPeriodo: [...(config.caratula?.lineasPeriodo ?? [])],
        etiquetaAdicional: config.caratula?.etiquetaAdicional ?? "",
        lineasAdicionales: [...(config.caratula?.lineasAdicionales ?? [])] },
      indices: { ...CONFIG_PREDETERMINADA.indices, ...config.indices },
      encabezado: {
        alto: config.encabezado?.alto ?? CONFIG_PREDETERMINADA.encabezado.alto,
        padding: { ...CONFIG_PREDETERMINADA.encabezado.padding, ...config.encabezado?.padding },
      },
      contenido: { padding: { ...CONFIG_PREDETERMINADA.contenido.padding, ...config.contenido?.padding } },
      piePagina: {
        alto: config.piePagina?.alto ?? CONFIG_PREDETERMINADA.piePagina.alto,
        padding: { ...CONFIG_PREDETERMINADA.piePagina.padding, ...config.piePagina?.padding },
      },
      tituloSeccion: { ...CONFIG_PREDETERMINADA.tituloSeccion, ...config.tituloSeccion },
      tabla: { ...CONFIG_PREDETERMINADA.tabla, ...config.tabla },
      imagen: { ...CONFIG_PREDETERMINADA.imagen, ...config.imagen },
      row: { ...CONFIG_PREDETERMINADA.row, ...config.row },
      agenda: { ...CONFIG_PREDETERMINADA.agenda, ...config.agenda },
      colores: { ...CONFIG_PREDETERMINADA.colores, ...config.colores },
      orientacionTexto: config.orientacionTexto ?? CONFIG_PREDETERMINADA.orientacionTexto,
      orientacionLeyenda: config.orientacionLeyenda ?? CONFIG_PREDETERMINADA.orientacionLeyenda,
      fuente: { ...CONFIG_PREDETERMINADA.fuente, ...config.fuente },
    };
    this.validarConfig();
    this.pdf = new jsPDF({ format: this.config.pagina.formato, unit: "mm" });
    this.pdf.addPage(); // La primera página se reserva para la carátula.
    this.yContenido = this.inicioContenido;
  }

  /** El encabezado se repite en cada página. Debe configurarse antes del contenido. */
  agregarEncabezado(encabezado: Encabezado): this {
    this.asegurarEditable();
    if (this.contenidoIniciado) throw new Error("Configura el encabezado antes de agregar contenido");
    if (this.encabezado) throw new Error("El encabezado ya fue configurado");
    this.encabezado = encabezado;
    this.dibujarEncabezado();
    return this;
  }

  /** El pie se dibuja en todas las páginas al generar el PDF. */
  agregarPiePagina(piePagina: PiePagina): this {
    this.asegurarEditable();
    this.piePagina = piePagina;
    return this;
  }

  /** Agrega párrafos y crea páginas cuando se agota el área de contenido. */
  agregarContenido(texto: string, estilo: EstiloTexto = {}): this {
    this.asegurarEditable();
    this.contenidoIniciado = true;
    const textoEstilo = this.resolverEstilo(estilo, this.config.fuente.cuerpo, this.config.colores.cuerpo);
    const altoLinea = textoEstilo.tamano * 25.4 / 72 * this.config.fuente.interlineado;
    this.aplicarEstilo(textoEstilo);

    const parrafos = texto.split(/\r?\n/);
    for (const [indice, parrafo] of parrafos.entries()) {
      if (!parrafo.trim()) {
        this.avanzar(altoLinea);
        continue;
      }
      for (const linea of this.pdf.splitTextToSize(parrafo, this.anchoContenido) as string[]) {
        this.avanzar(altoLinea);
        this.aplicarEstilo(textoEstilo);
        this.escribirTexto(linea, this.xContenido, this.anchoContenido, this.yContenido, textoEstilo);
      }
      if (indice < parrafos.length - 1) this.avanzar(altoLinea * 0.45);
    }
    return this;
  }

  /** Inicia una página nueva conservando el encabezado y el pie configurados. */
  nuevaPagina(): this {
    this.asegurarEditable();
    this.contenidoIniciado = true;
    this.crearPagina();
    return this;
  }

  /** Numera secciones según Config: A., 1. o I. */
  agregarTitulo(titulo: string, estilo: OpcionesTitulo = {}): this {
    this.asegurarEditable();
    if (!titulo.trim()) throw new Error("El título de sección no puede estar vacío");
    this.contenidoIniciado = true;
    const textoEstilo = this.resolverEstilo(estilo, this.config.fuente.tituloSeccion, this.config.colores.tituloSeccion);
    const numero = this.formatoNumero(++this.numeroTitulo);
    this.numeroSubtitulo = 0;
    this.aplicarEstilo(textoEstilo, "bold");
    const lineas = this.pdf.splitTextToSize(`${numero}. ${titulo}`, this.anchoContenido) as string[];
    const altoLinea = textoEstilo.tamano * 25.4 / 72 * this.config.fuente.interlineado;
    const alto = this.config.tituloSeccion.espacioAntes + lineas.length * altoLinea
      + this.config.tituloSeccion.espacioDespues;
    this.reservar(alto);
    if (estilo.indexable !== false) this.registrarIndice("titulo", `${numero}. ${titulo}`);
    this.yContenido += this.config.tituloSeccion.espacioAntes;
    this.aplicarEstilo(textoEstilo, "bold");
    for (const linea of lineas) {
      this.yContenido += altoLinea;
      this.escribirTexto(linea, this.xContenido, this.anchoContenido, this.yContenido, textoEstilo);
    }
    this.yContenido += this.config.tituloSeccion.espacioDespues;
    return this;
  }

  /** Añade un título de segundo nivel, numerado dentro de la sección e indexable. */
  agregarSubtitulo(titulo: string, estilo: OpcionesTitulo = {}): this {
    this.asegurarEditable();
    if (!titulo.trim()) throw new Error("El subtítulo no puede estar vacío");
    const textoEstilo = this.resolverEstilo(estilo, this.config.fuente.subtitulo + 1,
      this.config.colores.tituloSeccion);
    this.aplicarEstilo(textoEstilo, "bold");
    const texto = `${this.numeroSubtitulo + 1}. ${titulo}`;
    const lineas = this.pdf.splitTextToSize(texto, this.anchoContenido) as string[];
    const altoLinea = textoEstilo.tamano * 25.4 / 72 * this.config.fuente.interlineado;
    this.reservar(4 + lineas.length * altoLinea + 3);
    this.numeroSubtitulo++;
    if (estilo.indexable !== false) this.registrarIndice("subtitulo", texto);
    this.yContenido += 4;
    for (const linea of lineas) {
      this.yContenido += altoLinea;
      this.escribirTexto(linea, this.xContenido, this.anchoContenido, this.yContenido, textoEstilo);
    }
    this.yContenido += 3;
    return this;
  }

  /** Numera e indexa un subtítulo dibujado por otro componente en la página actual. */
  registrarSubtitulo(titulo: string): string {
    this.asegurarEditable();
    if (!titulo.trim()) throw new Error("El subtítulo no puede estar vacío");
    const texto = `${++this.numeroSubtitulo}. ${titulo}`;
    this.registrarIndice("subtitulo", texto);
    return texto;
  }

  /** Dibuja una tabla al ancho útil. Repite sus encabezados si pasa a otra página. */
  agregarTabla(tabla: Tabla, area?: { x: number; ancho: number; sinEncabezadoAlPaginar?: boolean }): this {
    this.asegurarEditable();
    const xTabla = area?.x ?? this.xContenido;
    const anchoTabla = area?.ancho ?? this.anchoContenido;
    const paddingCelda = tabla.paddingCelda ?? this.config.tabla.paddingCelda;
    const altoMinimoFila = tabla.altoMinimoFila ?? this.config.tabla.altoMinimoFila;
    if (paddingCelda < 0 || altoMinimoFila <= 0) throw new Error("Dimensiones de celda inválidas");
    if (!tabla.encabezados.length || tabla.filas.some((fila) => fila.length !== tabla.encabezados.length)) {
      throw new Error("La tabla necesita encabezados y filas con el mismo número de columnas");
    }
    if (anchoTabla / tabla.encabezados.length <= 2 * paddingCelda) {
      throw new Error("Las columnas de la tabla no dejan espacio para el texto");
    }
    this.contenidoIniciado = true;
    const anchoCelda = anchoTabla / tabla.encabezados.length;
    const estiloCuerpo = this.resolverEstilo(tabla.estilo, this.config.fuente.tabla, this.config.colores.tabla);
    const estiloEncabezado = this.resolverEstilo({ ...tabla.estilo, ...tabla.estiloEncabezado },
      this.config.fuente.tabla, this.config.colores.tabla);
    const estiloLeyenda = this.resolverEstiloLeyenda(tabla.estilo, tabla.estiloLeyenda,
      tabla.orientacionLeyenda);
    const leyenda = this.leyendaVisible(tabla)
      ? this.prepararLeyenda(`Tabla ${this.numeroTabla + 1} - ${tabla.leyenda}`, estiloLeyenda) : null;
    const encabezado = this.prepararFila(tabla.encabezados, anchoCelda, estiloEncabezado, true,
      paddingCelda, altoMinimoFila);
    const filas = tabla.filas.map((fila) => this.prepararFila(fila.map(String), anchoCelda, estiloCuerpo,
      false, paddingCelda, altoMinimoFila));
    const primera = filas[0];
    this.reservar(encabezado.alto + (primera?.alto ?? 0)
      + (filas.length <= 1 && leyenda ? this.config.tabla.espacioLeyenda + leyenda.alto : 0),
    area?.sinEncabezadoAlPaginar !== true);
    if (tabla.indexable !== false) this.registrarIndice("tabla",
      `Tabla ${this.numeroTabla + 1}${tabla.leyenda?.trim() ? ` - ${tabla.leyenda}` : ""}`);
    this.dibujarFila(encabezado, anchoCelda, estiloEncabezado, true, xTabla, paddingCelda);

    for (const [indice, preparada] of filas.entries()) {
      const ultimo = indice === filas.length - 1;
      const reservaLeyenda = ultimo && leyenda ? this.config.tabla.espacioLeyenda + leyenda.alto : 0;
      if (this.yContenido + preparada.alto + reservaLeyenda > this.finContenido) {
        this.crearPagina(area?.sinEncabezadoAlPaginar !== true);
        this.reservar(encabezado.alto + preparada.alto + reservaLeyenda,
          area?.sinEncabezadoAlPaginar !== true);
        this.dibujarFila(encabezado, anchoCelda, estiloEncabezado, true, xTabla, paddingCelda);
      }
      this.dibujarFila(preparada, anchoCelda, estiloCuerpo, false, xTabla, paddingCelda);
    }
    if (leyenda) {
      this.yContenido += this.config.tabla.espacioLeyenda;
      this.dibujarLeyenda(leyenda, estiloLeyenda);
    }
    this.numeroTabla++;
    return this;
  }

  /** Ajusta la imagen al ancho útil sin deformarla y mantiene su leyenda debajo. */
  agregarImagen(imagen: Imagen): this {
    this.asegurarEditable();
    this.contenidoIniciado = true;
    const propiedades = this.pdf.getImageProperties(imagen.datos);
    if (!propiedades.width || !propiedades.height) throw new Error("La imagen no tiene dimensiones válidas");
    const estiloLeyenda = this.resolverEstiloLeyenda(imagen.estilo, imagen.estiloLeyenda,
      imagen.orientacionLeyenda);
    const leyenda = this.leyendaVisible(imagen)
      ? this.prepararLeyenda(`Figura ${this.numeroFigura + 1} - ${imagen.leyenda}`, estiloLeyenda) : null;
    const espacio = leyenda ? this.config.imagen.espacioLeyenda : 0;
    const altoDisponible = this.finContenido - this.inicioContenido - espacio - (leyenda?.alto ?? 0);
    if (altoDisponible <= 0) throw new Error("No hay espacio para la imagen y su leyenda");
    const escala = Math.min(this.anchoContenido / propiedades.width, altoDisponible / propiedades.height);
    const ancho = propiedades.width * escala;
    const alto = propiedades.height * escala;
    this.reservar(alto + espacio + (leyenda?.alto ?? 0));
    if (imagen.indexable !== false) this.registrarIndice("figura",
      `Figura ${this.numeroFigura + 1}${imagen.leyenda?.trim() ? ` - ${imagen.leyenda}` : ""}`);
    const x = this.xContenido + (this.anchoContenido - ancho) / 2;
    this.pdf.addImage(imagen.datos, imagen.formato, x, this.yContenido, ancho, alto);
    this.yContenido += alto + espacio;
    if (leyenda) this.dibujarLeyenda(leyenda, estiloLeyenda);
    this.numeroFigura++;
    return this;
  }

  /** Renderiza una configuración de Chart.js a PNG para usarla como figura. */
  renderizarGrafico(configuracion: ChartConfiguration, anchoPx = 900, altoPx = 450): Buffer {
    if (![anchoPx, altoPx].every((valor) => Number.isInteger(valor) && valor > 0 && valor <= 4000)) {
      throw new Error("Dimensiones de gráfico inválidas");
    }
    const canvas = createCanvas(anchoPx, altoPx);
    const grafico = new Chart(canvas as unknown as HTMLCanvasElement, {
      ...configuracion,
      options: { ...configuracion.options, responsive: false, animation: false },
    } as ChartConfiguration);
    try {
      return canvas.toBuffer("image/png");
    } finally {
      grafico.destroy();
    }
  }

  /** Renderiza Chart.js y lo agrega con la misma leyenda y numeración de una figura. */
  agregarGrafico(grafico: Grafico): this {
    const { configuracion, anchoPx, altoPx, ...opcionesFigura } = grafico;
    return this.agregarImagen({ ...opcionesFigura,
      datos: this.renderizarGrafico(configuracion, anchoPx, altoPx), formato: "PNG" });
  }

  /** Dibuja la agenda con datos inyectados, sin consultar servicios externos. */
  agregarCalendarioAgenda(calendario?: DatosCalendarioAgenda,
    opciones: { mes?: number; anio?: number; periodo?: { inicio: string; fin: string };
      subtitulo?: string } = {}): this {
    this.asegurarEditable();
    this.contenidoIniciado = true;
    if (this.finContenido - this.yContenido < ALTO_MINICALENDARIO * this.anchoContenido / 112
      + 45 + (opciones.subtitulo ? 13 : 0)) this.crearPagina();
    if (opciones.subtitulo) this.agregarSubtitulo(opciones.subtitulo);
    const resultado = CalendarioAgendaPDF.render(this.pdf, {
      calendario,
      mes: opciones.mes, anio: opciones.anio, periodo: opciones.periodo,
      startY: this.yContenido,
      marginX: this.xContenido,
      contentWidth: this.anchoContenido,
      bottomY: this.finContenido,
      theme: { primario: this.config.colores.encabezado,
        secundario: this.config.colores.subtitulo,
        ...this.config.agenda,
        fuente: this.config.fuente.familia },
      onNewPage: () => { this.crearPagina(); return this.yContenido; },
    });
    this.yContenido = resultado.endY;
    return this;
  }

  /** Dibuja incidencias ya normalizadas, sin conectarse al servicio de datos. */
  agregarAlertasVisual(alertas: readonly AlertaVisualNormalizada[], periodo: { inicio: string; fin: string }): this {
    this.asegurarEditable();
    this.contenidoIniciado = true;
    if (this.finContenido - this.yContenido < 35) this.crearPagina();
    const resultado = AlertasVisualPDF.render(this.pdf, {
      alertas, periodo, startY: this.yContenido,
      marginX: this.xContenido, contentWidth: this.anchoContenido, bottomY: this.finContenido,
      enlaceHoja: process.env.MAIN_SHEETS_URL,
      theme: { primario: this.config.colores.encabezado,
        secundario: this.config.colores.subtitulo,
        linea: this.config.agenda.linea, fuente: this.config.fuente.familia },
      onNewPage: () => { this.crearPagina(); return this.yContenido; },
      onAlertTitle: (titulo) => this.registrarSubtitulo(titulo),
      onTable: (tabla, startY, x, ancho) => {
        this.yContenido = startY;
        const paginasAntes = this.pdf.getNumberOfPages();
        this.agregarTabla(tabla, { x, ancho });
        return { endY: this.yContenido,
          paginasAgregadas: this.pdf.getNumberOfPages() - paginasAntes };
      },
    });
    this.yContenido = resultado.endY;
    return this;
  }

  /** Añade indicadores acumulados ya calculados, con gráficos y paginación de la plantilla. */
  agregarIndicadoresCombustible(datos: DatosIndicadoresCombustible,
    opciones: { tituloSeccion?: string; mostrarTitulo?: boolean } = {}): this {
    this.asegurarEditable();
    this.contenidoIniciado = true;
    this.agregarTitulo(opciones.tituloSeccion ?? "Rendimiento del Combustible");
    const resultado = IndicadoresCombustiblePDF.render(this.pdf, {
      datos, startY: this.yContenido, marginX: this.xContenido,
      contentWidth: this.anchoContenido, bottomY: this.finContenido,
      mostrarTitulo: opciones.mostrarTitulo ?? false,
      theme: { primario: this.config.colores.encabezado, secundario: this.config.colores.subtitulo,
        linea: this.config.agenda.linea, fuente: this.config.fuente.familia },
      onNewPage: () => { this.crearPagina(); return this.yContenido; },
      onSubtitulo: (titulo, startY) => {
        this.yContenido = startY;
        const paginasAntes = this.pdf.getNumberOfPages();
        this.agregarSubtitulo(titulo);
        return { endY: this.yContenido,
          paginasAgregadas: this.pdf.getNumberOfPages() - paginasAntes };
      },
      renderChart: (config, anchoPx, altoPx) => this.renderizarGrafico(config, anchoPx, altoPx),
      onTable: (tabla, startY, x, ancho) => {
        this.yContenido = startY;
        const paginasAntes = this.pdf.getNumberOfPages();
        this.agregarTabla(tabla, { x, ancho });
        return { endY: this.yContenido,
          paginasAgregadas: this.pdf.getNumberOfPages() - paginasAntes };
      },
    });
    this.yContenido = resultado.endY;
    return this;
  }

  /** Coloca texto, tablas o imágenes en columnas dentro de una misma sección. */
  agregarRow(row: Row): this {
    this.asegurarEditable();
    if (!row.elementos.length) throw new Error("Row necesita al menos un elemento");
    const espacio = row.espacio ?? this.config.row.espacio;
    const ancho = (this.anchoContenido - espacio * (row.elementos.length - 1)) / row.elementos.length;
    if (!Number.isFinite(espacio) || espacio < 0 || ancho <= 0) throw new Error("Row no deja ancho suficiente");

    const estiloRow = this.resolverEstiloLeyenda(row.estilo, row.estiloLeyenda,
      row.orientacionLeyenda);
    const leyendaRow = this.leyendaVisible(row)
      ? this.prepararLeyenda(`Sección ${this.numeroSeccion + 1} - ${row.leyenda}`, estiloRow) : null;
    const espacioLeyendaRow = leyendaRow ? this.config.row.espacioLeyenda : 0;
    const altoMaximo = this.finContenido - this.inicioContenido - espacioLeyendaRow - (leyendaRow?.alto ?? 0);
    let tablas = 0;
    let figuras = 0;

    const elementosNormalizados: ElementoDibujable[] = row.elementos.map((elemento) => {
      if (elemento.tipo !== "grafico") return elemento;
      const { tipo: _tipo, configuracion, anchoPx, altoPx, ...opcionesFigura } = elemento;
      return { tipo: "imagen", ...opcionesFigura,
        datos: this.renderizarGrafico(configuracion, anchoPx, altoPx), formato: "PNG" };
    });

    const elementos = elementosNormalizados.map((elemento) => {
      if (elemento.tipo === "texto") {
        const estilo = this.resolverEstilo({ ...row.estilo, ...elemento.estilo },
          this.config.fuente.cuerpo, this.config.colores.cuerpo);
        this.aplicarEstilo(estilo);
        const lineas = elemento.texto.split(/\r?\n/).flatMap((parrafo) =>
          parrafo ? this.pdf.splitTextToSize(parrafo, ancho) as string[] : [""]);
        const altoLinea = estilo.tamano * 25.4 / 72 * this.config.fuente.interlineado;
        return { alto: lineas.length * altoLinea, dibujar: (x: number, y: number) => {
          this.aplicarEstilo(estilo);
          for (const [indice, linea] of lineas.entries()) {
            if (linea) this.escribirTexto(linea, x, ancho, y + (indice + 1) * altoLinea, estilo);
          }
        } };
      }

      if (elemento.tipo === "tabla") {
        if (!elemento.encabezados.length || elemento.filas.some((fila) => fila.length !== elemento.encabezados.length)) {
          throw new Error("La tabla de Row tiene columnas inconsistentes");
        }
        const anchoCelda = ancho / elemento.encabezados.length;
        const paddingCelda = elemento.paddingCelda ?? this.config.tabla.paddingCelda;
        const altoMinimoFila = elemento.altoMinimoFila ?? this.config.tabla.altoMinimoFila;
        if (paddingCelda < 0 || altoMinimoFila <= 0) throw new Error("Dimensiones de celda inválidas");
        if (anchoCelda <= 2 * paddingCelda) throw new Error("La tabla de Row es demasiado estrecha");
        const estiloCuerpo = this.resolverEstilo({ ...row.estilo, ...elemento.estilo },
          this.config.fuente.tabla, this.config.colores.tabla);
        const estiloEncabezado = this.resolverEstilo({ ...row.estilo, ...elemento.estilo, ...elemento.estiloEncabezado },
          this.config.fuente.tabla, this.config.colores.tabla);
        const estiloLeyenda = this.resolverEstiloLeyenda({ ...row.estilo, ...elemento.estilo },
          elemento.estiloLeyenda, elemento.orientacionLeyenda);
        const numeroTabla = this.numeroTabla + ++tablas;
        const leyenda = this.leyendaVisible(elemento)
          ? this.prepararLeyenda(`Tabla ${numeroTabla} - ${elemento.leyenda}`, estiloLeyenda, ancho) : null;
        const encabezado = this.prepararFila(elemento.encabezados, anchoCelda, estiloEncabezado, true,
          paddingCelda, altoMinimoFila);
        const filas = elemento.filas.map((fila) => this.prepararFila(fila.map(String), anchoCelda, estiloCuerpo,
          false, paddingCelda, altoMinimoFila));
        const altoTabla = encabezado.alto + filas.reduce((total, fila) => total + fila.alto, 0);
        const altoLeyenda = leyenda ? this.config.tabla.espacioLeyenda + leyenda.alto : 0;
        return { alto: altoTabla + altoLeyenda, dibujar: (x: number, y: number) => {
          this.dibujarFilaEn(encabezado, anchoCelda, estiloEncabezado, true, x, y, paddingCelda);
          let yFila = y + encabezado.alto;
          for (const fila of filas) {
            this.dibujarFilaEn(fila, anchoCelda, estiloCuerpo, false, x, yFila, paddingCelda);
            yFila += fila.alto;
          }
          if (leyenda) this.dibujarLeyendaEn(leyenda, estiloLeyenda, x, ancho,
            yFila + this.config.tabla.espacioLeyenda);
        } };
      }

      const propiedades = this.pdf.getImageProperties(elemento.datos);
      if (!propiedades.width || !propiedades.height) throw new Error("La imagen de Row no tiene dimensiones válidas");
      const estiloLeyenda = this.resolverEstiloLeyenda({ ...row.estilo, ...elemento.estilo },
        elemento.estiloLeyenda, elemento.orientacionLeyenda);
      const numeroFigura = this.numeroFigura + ++figuras;
      const leyenda = this.leyendaVisible(elemento)
        ? this.prepararLeyenda(`Figura ${numeroFigura} - ${elemento.leyenda}`, estiloLeyenda, ancho) : null;
      const espacioImagen = leyenda ? this.config.imagen.espacioLeyenda : 0;
      const altoImagenMaximo = altoMaximo - espacioImagen - (leyenda?.alto ?? 0);
      if (altoImagenMaximo <= 0) throw new Error("La imagen de Row no cabe con su leyenda");
      const escala = Math.min(ancho / propiedades.width, altoImagenMaximo / propiedades.height);
      const anchoImagen = propiedades.width * escala;
      const altoImagen = propiedades.height * escala;
      return { alto: altoImagen + espacioImagen + (leyenda?.alto ?? 0), dibujar: (x: number, y: number) => {
        this.pdf.addImage(elemento.datos, elemento.formato, x + (ancho - anchoImagen) / 2, y,
          anchoImagen, altoImagen);
        if (leyenda) this.dibujarLeyendaEn(leyenda, estiloLeyenda, x, ancho,
          y + altoImagen + espacioImagen);
      } };
    });

    const altoRow = Math.max(...elementos.map((elemento) => elemento.alto));
    this.reservar(altoRow + espacioLeyendaRow + (leyendaRow?.alto ?? 0));
    if (row.indexable !== false) this.registrarIndice("row",
      `Sección ${this.numeroSeccion + 1}${row.leyenda?.trim() ? ` - ${row.leyenda}` : ""}`);
    let numeroTablaRow = this.numeroTabla;
    let numeroFiguraRow = this.numeroFigura;
    for (const elemento of elementosNormalizados) {
      if (elemento.tipo === "tabla") {
        numeroTablaRow++;
        if (elemento.indexable !== false) this.registrarIndice("tabla",
          `Tabla ${numeroTablaRow}${elemento.leyenda?.trim() ? ` - ${elemento.leyenda}` : ""}`);
      } else if (elemento.tipo === "imagen") {
        numeroFiguraRow++;
        if (elemento.indexable !== false) this.registrarIndice("figura",
          `Figura ${numeroFiguraRow}${elemento.leyenda?.trim() ? ` - ${elemento.leyenda}` : ""}`);
      }
    }
    this.contenidoIniciado = true;
    for (const [indice, elemento] of elementos.entries()) {
      elemento.dibujar(this.xContenido + indice * (ancho + espacio), this.yContenido);
    }
    this.yContenido += altoRow + espacioLeyendaRow;
    if (leyendaRow) this.dibujarLeyenda(leyendaRow, estiloRow);
    this.numeroTabla += tablas;
    this.numeroFigura += figuras;
    this.numeroSeccion++;
    return this;
  }

  /** Devuelve un Buffer listo para enviar o guardar. Finaliza el documento. */
  generarBuffer(): Buffer {
    if (!this.finalizado) {
      this.dibujarCaratula();
      const paginasIndice = this.planificarIndices();
      for (let i = 0; i < paginasIndice.length; i++) this.pdf.insertPage(2);
      this.dibujarIndices(paginasIndice);
      const paginas = this.pdf.getNumberOfPages();
      for (let pagina = 2; pagina <= paginas; pagina++) {
        this.pdf.setPage(pagina);
        this.dibujarPiePagina(pagina - 1, paginas - 1);
      }
      this.finalizado = true;
    }
    return Buffer.from(this.pdf.output("arraybuffer"));
  }

  private get anchoPagina(): number { return this.pdf.internal.pageSize.getWidth(); }
  private get altoPagina(): number { return this.pdf.internal.pageSize.getHeight(); }
  private get xContenido(): number { return this.config.pagina.margen + this.config.contenido.padding.izquierda; }
  private get anchoContenido(): number {
    return this.anchoPagina - 2 * this.config.pagina.margen
      - this.config.contenido.padding.izquierda - this.config.contenido.padding.derecha;
  }
  private get inicioContenido(): number {
    return this.config.pagina.margen + this.config.encabezado.alto + this.config.contenido.padding.arriba;
  }
  private get inicioContenidoSinEncabezado(): number {
    return this.config.pagina.margen + this.config.contenido.padding.arriba;
  }
  private get finContenido(): number {
    return this.altoPagina - this.config.pagina.margen - this.config.piePagina.alto
      - this.config.contenido.padding.abajo;
  }

  private registrarIndice(tipo: EntradaIndice["tipo"], texto: string): void {
    this.entradasIndice.push({ tipo, texto, pagina: this.pdf.getCurrentPageInfo().pageNumber });
  }

  private dibujarCaratula(): void {
    this.pdf.setPage(1);
    if (this.config.caratula.alineacion === "izquierda") {
      const x = this.xContenido;
      const ancho = this.anchoContenido;
      let y = this.altoPagina * 0.32;
      this.pdf.setFont(this.config.fuente.familia, "bold");
      this.pdf.setFontSize(this.config.fuente.titulo + 2);
      this.pdf.setTextColor(...this.config.colores.encabezado);
      const titulo = this.tituloCaratulaExplicito ? this.config.caratula.titulo
        : this.encabezado?.titulo ?? this.config.caratula.titulo;
      for (const linea of this.pdf.splitTextToSize(titulo, ancho) as string[]) {
        this.pdf.text(linea, x, y);
        y += 8;
      }
      y += 5;
      if (this.config.caratula.subtitulo) {
        this.pdf.setFont(this.config.fuente.familia, "normal");
        this.pdf.setFontSize(this.config.fuente.subtitulo + 2);
        this.pdf.setTextColor(...this.config.colores.subtitulo);
        this.pdf.text(this.config.caratula.subtitulo, x, y);
        y += 12;
      }
      this.pdf.setDrawColor(...this.config.agenda.linea);
      this.pdf.setLineWidth(0.2);
      this.pdf.line(x, y, x + ancho, y);
      y += 11;
      if (this.config.caratula.etiquetaPeriodo) {
        this.pdf.setFont(this.config.fuente.familia, "bold");
        this.pdf.setFontSize(this.config.fuente.subtitulo);
        this.pdf.setTextColor(...this.config.colores.encabezado);
        this.pdf.text(this.config.caratula.etiquetaPeriodo, x, y);
        y += 9;
      }
      this.pdf.setFont(this.config.fuente.familia, "normal");
      this.pdf.setFontSize(this.config.fuente.cuerpo + 1);
      this.pdf.setTextColor(...this.config.colores.cuerpo);
      for (const linea of this.config.caratula.lineasPeriodo) {
        this.pdf.text(linea, x, y);
        y += 8;
      }
      if (this.config.caratula.etiquetaAdicional) {
        y += 8;
        this.pdf.setFont(this.config.fuente.familia, "bold");
        this.pdf.setFontSize(this.config.fuente.subtitulo);
        this.pdf.setTextColor(...this.config.colores.encabezado);
        this.pdf.text(this.config.caratula.etiquetaAdicional, x, y);
        y += 9;
        this.pdf.setFont(this.config.fuente.familia, "normal");
        this.pdf.setFontSize(this.config.fuente.cuerpo + 1);
        this.pdf.setTextColor(...this.config.colores.cuerpo);
        for (const linea of this.config.caratula.lineasAdicionales) {
          this.pdf.text(linea, x, y);
          y += 8;
        }
      }
      y += 10;
      this.pdf.setFontSize(this.config.fuente.piePagina + 1);
      this.pdf.setTextColor(...this.config.colores.subtitulo);
      this.pdf.text(`Fecha de emisión: ${this.config.caratula.fechaEmision}`, x, y);
      return;
    }
    const x = this.anchoPagina / 2;
    const y = this.altoPagina / 2;
    this.pdf.setFont(this.config.fuente.familia, "bold");
    this.pdf.setFontSize(this.config.fuente.titulo * 1.5);
    this.pdf.setTextColor(...this.config.colores.encabezado);
    const titulo = this.tituloCaratulaExplicito ? this.config.caratula.titulo
      : this.encabezado?.titulo ?? this.config.caratula.titulo;
    this.pdf.text(titulo, x, y - 6, { align: "center" });
    this.pdf.setFont(this.config.fuente.familia, "normal");
    this.pdf.setFontSize(this.config.fuente.subtitulo + 2);
    this.pdf.setTextColor(...this.config.colores.subtitulo);
    this.pdf.text(`Fecha de emisión: ${this.config.caratula.fechaEmision}`, x, y + 7, { align: "center" });
  }

  private planificarIndices(): Array<Array<{ tipo: "titulo" | "grupo" | "entrada"; texto: string;
    y: number; lineas?: string[]; pagina?: number; nivel?: number }>> {
    type Bloque = { tipo: "titulo" | "grupo" | "entrada"; texto: string;
      y: number; lineas?: string[]; pagina?: number; nivel?: number };
    const paginas: Bloque[][] = [];
    const xTexto = this.anchoContenido - 32;
    const altoLinea = this.config.fuente.cuerpo * 25.4 / 72 * this.config.fuente.interlineado;
    let y = this.inicioContenido;
    const nuevaPagina = () => {
      paginas.push([]);
      y = this.inicioContenido;
      y += 10;
      paginas.at(-1)!.push({ tipo: "titulo", texto: this.config.indices.titulo, y });
    };
    const grupos = [
      { nombre: "Contenido", entradas: this.entradasIndice.filter((e) => e.tipo === "titulo" || e.tipo === "subtitulo" || e.tipo === "row") },
      { nombre: this.config.indices.tituloTablas, entradas: this.entradasIndice.filter((e) => e.tipo === "tabla") },
      { nombre: this.config.indices.tituloFiguras, entradas: this.entradasIndice.filter((e) => e.tipo === "figura") },
    ].filter((grupo) => grupo.entradas.length > 0);
    if (!grupos.length) return [];
    nuevaPagina();
    for (const grupo of grupos) {
      const preparar = (entrada: { texto: string; pagina: number }) => {
        this.pdf.setFont(this.config.fuente.familia, "normal");
        this.pdf.setFontSize(this.config.fuente.cuerpo);
        const lineas = this.pdf.splitTextToSize(entrada.texto, xTexto) as string[];
        return { ...entrada, lineas, alto: Math.max(this.config.indices.altoFila, lineas.length * altoLinea) };
      };
      const preparadas = grupo.entradas.map(preparar);
      const altoGrupo = this.config.indices.espacioGrupo + 6;
      if (y + altoGrupo + preparadas[0].alto > this.finContenido) nuevaPagina();
      y += altoGrupo;
      paginas.at(-1)!.push({ tipo: "grupo", texto: grupo.nombre, y });
      for (const entrada of preparadas) {
        if (y + entrada.alto > this.finContenido) {
          nuevaPagina();
          y += altoGrupo;
          paginas.at(-1)!.push({ tipo: "grupo", texto: `${grupo.nombre} (continuación)`, y });
        }
        y += entrada.alto;
        paginas.at(-1)!.push({ tipo: "entrada", texto: entrada.texto, y,
          lineas: entrada.lineas, pagina: entrada.pagina,
          nivel: "tipo" in entrada && entrada.tipo === "subtitulo" ? 2 : 1 });
      }
    }
    return paginas;
  }

  private dibujarIndices(paginas: ReturnType<ReportesPdfService["planificarIndices"]>): void {
    for (const [indice, bloques] of paginas.entries()) {
      this.pdf.setPage(indice + 2);
      this.dibujarEncabezado();
      for (const bloque of bloques) {
        if (bloque.tipo === "titulo") {
          this.pdf.setFont(this.config.fuente.familia, "bold");
          this.pdf.setFontSize(this.config.fuente.tituloSeccion + 3);
          this.pdf.setTextColor(...this.config.colores.tituloSeccion);
          this.pdf.text(bloque.texto, this.xContenido, bloque.y);
        } else if (bloque.tipo === "grupo") {
          this.pdf.setFont(this.config.fuente.familia, "bold");
          this.pdf.setFontSize(this.config.fuente.cuerpo + 1);
          this.pdf.setTextColor(...this.config.colores.tituloSeccion);
          this.pdf.text(bloque.texto, this.xContenido, bloque.y);
        } else {
          this.pdf.setFont(this.config.fuente.familia, "normal");
          this.pdf.setFontSize(this.config.fuente.cuerpo);
          this.pdf.setTextColor(...this.config.colores.cuerpo);
          const xEntrada = this.xContenido + (bloque.nivel === 2 ? 7 : 2);
          const xPagina = this.xContenido + this.anchoContenido - 2;
          const altoLinea = this.config.fuente.cuerpo * 25.4 / 72 * this.config.fuente.interlineado;
          const lineas = bloque.lineas ?? [];
          for (const [numero, linea] of lineas.entries()) {
            this.pdf.text(linea, xEntrada, bloque.y - (lineas.length - 1 - numero) * altoLinea);
          }
          if (bloque.pagina && lineas.length) {
            const numeroPagina = String(bloque.pagina + paginas.length - 1);
            const inicioLinea = xEntrada + this.pdf.getTextWidth(lineas.at(-1)!) + 3;
            const finLinea = xPagina - this.pdf.getTextWidth(numeroPagina) - 3;
            if (finLinea > inicioLinea + 3) {
              this.pdf.setDrawColor(165, 177, 190);
              this.pdf.setLineWidth(0.18);
              this.pdf.line(inicioLinea, bloque.y + 0.8, finLinea, bloque.y + 0.8);
            }
            this.pdf.text(numeroPagina, xPagina, bloque.y, { align: "right" });
          }
        }
      }
    }
  }

  private avanzar(distancia: number): void {
    if (this.yContenido + distancia > this.finContenido) {
      this.crearPagina();
    }
    this.yContenido += distancia;
  }

  private resolverEstilo(local: EstiloTexto | undefined, tamano: number, color: ColorTexto): EstiloResuelto {
    const resultado = {
      color: local?.color ?? color,
      fuente: local?.fuente ?? this.config.fuente.familia,
      tamano: local?.tamano ?? tamano,
      orientacion: local?.orientacion ?? this.config.orientacionTexto,
    };
    if (!resultado.fuente.trim() || !Number.isFinite(resultado.tamano) || resultado.tamano <= 0
      || !["izquierda", "centro", "derecha"].includes(resultado.orientacion)
      || resultado.color.length !== 3 || resultado.color.some((canal) => !Number.isInteger(canal) || canal < 0 || canal > 255)) {
      throw new Error("Estilo de texto inválido");
    }
    return resultado;
  }

  private resolverEstiloLeyenda(base: EstiloTexto | undefined, especifico: EstiloTexto | undefined,
    orientacion?: OrientacionTexto): EstiloResuelto {
    return this.resolverEstilo({ ...base, ...especifico,
      orientacion: orientacion ?? especifico?.orientacion ?? base?.orientacion ?? this.config.orientacionLeyenda },
    this.config.fuente.leyenda, this.config.colores.leyenda);
  }

  private aplicarEstilo(estilo: EstiloResuelto, variante: "normal" | "bold" | "italic" = "normal"): void {
    this.pdf.setFont(estilo.fuente, variante);
    this.pdf.setFontSize(estilo.tamano);
    this.pdf.setTextColor(...estilo.color);
  }

  private escribirTexto(texto: string, x: number, ancho: number, y: number, estilo: EstiloResuelto): void {
    const align = { izquierda: "left", centro: "center", derecha: "right" } as const;
    const puntoX = estilo.orientacion === "izquierda" ? x
      : estilo.orientacion === "centro" ? x + ancho / 2 : x + ancho;
    this.pdf.text(texto, puntoX, y, { align: align[estilo.orientacion] });
  }

  private crearPagina(conEncabezado = true): void {
    this.pdf.addPage();
    if (conEncabezado) this.dibujarEncabezado();
    this.yContenido = conEncabezado ? this.inicioContenido : this.inicioContenidoSinEncabezado;
  }

  private reservar(alto: number, conEncabezado = true): void {
    if (alto > this.finContenido - this.inicioContenido) {
      throw new Error("El componente no cabe en una página");
    }
    if (this.yContenido + alto > this.finContenido) this.crearPagina(conEncabezado);
  }

  private formatoNumero(numero: number): string {
    switch (this.config.tituloSeccion.numeracion) {
      case "arabigos": return String(numero);
      case "letras": {
        let n = numero;
        let letras = "";
        while (n > 0) {
          n--;
          letras = String.fromCharCode(65 + n % 26) + letras;
          n = Math.floor(n / 26);
        }
        return letras;
      }
      case "romanos": {
        let n = numero;
        let romanos = "";
        for (const [valor, simbolo] of [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
          [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"],
          [5, "V"], [4, "IV"], [1, "I"]] as const) {
          while (n >= valor) { romanos += simbolo; n -= valor; }
        }
        return romanos;
      }
    }
  }

  private leyendaVisible(componente: { leyenda?: string; mostrarLeyenda?: boolean }): boolean {
    return componente.mostrarLeyenda !== false && Boolean(componente.leyenda?.trim());
  }

  private prepararLeyenda(texto: string, estilo: EstiloResuelto,
    ancho = this.anchoContenido): { lineas: string[]; alto: number } {
    this.aplicarEstilo(estilo, "italic");
    const lineas = this.pdf.splitTextToSize(texto, ancho) as string[];
    return { lineas, alto: lineas.length * estilo.tamano * 25.4 / 72 * this.config.fuente.interlineado };
  }

  private dibujarLeyenda(leyenda: { lineas: string[]; alto: number }, estilo: EstiloResuelto): void {
    this.dibujarLeyendaEn(leyenda, estilo, this.xContenido, this.anchoContenido, this.yContenido);
    this.yContenido += leyenda.alto;
  }

  private dibujarLeyendaEn(leyenda: { lineas: string[]; alto: number }, estilo: EstiloResuelto,
    x: number, ancho: number, y: number): void {
    this.aplicarEstilo(estilo, "italic");
    const altoLinea = leyenda.alto / leyenda.lineas.length;
    for (const [indice, linea] of leyenda.lineas.entries()) {
      this.escribirTexto(linea, x, ancho, y + (indice + 1) * altoLinea, estilo);
    }
  }

  private prepararFila(celdas: string[], anchoCelda: number, estilo: EstiloResuelto,
    encabezado: boolean, paddingCelda = this.config.tabla.paddingCelda,
    altoMinimoFila = this.config.tabla.altoMinimoFila): { lineas: string[][]; alto: number } {
    this.aplicarEstilo(estilo, encabezado ? "bold" : "normal");
    const lineas = celdas.map((celda) => this.pdf.splitTextToSize(celda, anchoCelda - 2 * paddingCelda) as string[]);
    const altoLinea = estilo.tamano * 25.4 / 72 * this.config.fuente.interlineado;
    const alto = Math.max(altoMinimoFila, Math.max(...lineas.map((c) => c.length)) * altoLinea + 2 * paddingCelda);
    return { lineas, alto };
  }

  private dibujarFila(fila: { lineas: string[][]; alto: number }, anchoCelda: number,
    estilo: EstiloResuelto, encabezado: boolean, xInicio = this.xContenido,
    paddingCelda = this.config.tabla.paddingCelda): void {
    this.dibujarFilaEn(fila, anchoCelda, estilo, encabezado, xInicio, this.yContenido, paddingCelda);
    this.yContenido += fila.alto;
  }

  private dibujarFilaEn(fila: { lineas: string[][]; alto: number }, anchoCelda: number,
    estilo: EstiloResuelto, encabezado: boolean, xInicio: number, yInicio: number,
    paddingCelda = this.config.tabla.paddingCelda): void {
    const altoLinea = estilo.tamano * 25.4 / 72 * this.config.fuente.interlineado;
    this.aplicarEstilo(estilo, encabezado ? "bold" : "normal");
    this.pdf.setDrawColor(210, 220, 230);
    for (const [indice, lineas] of fila.lineas.entries()) {
      const x = xInicio + indice * anchoCelda;
      if (encabezado) this.pdf.setFillColor(232, 239, 247);
      else this.pdf.setFillColor(255, 255, 255);
      this.pdf.rect(x, yInicio, anchoCelda, fila.alto, "FD");
      this.pdf.setTextColor(...estilo.color);
      for (const [numero, linea] of lineas.entries()) {
        this.escribirTexto(linea, x + paddingCelda, anchoCelda - 2 * paddingCelda,
          yInicio + paddingCelda + (numero + 1) * altoLinea, estilo);
      }
    }
  }

  private dibujarEncabezado(): void {
    if (!this.encabezado) return;
    const { margen } = this.config.pagina;
    const { padding, alto } = this.config.encabezado;
    const x = margen + padding.izquierda;
    const y = margen + padding.arriba;
    const ancho = this.anchoPagina - 2 * margen - padding.izquierda - padding.derecha;
    const estiloTitulo = this.resolverEstilo(this.encabezado.estilo, this.config.fuente.titulo,
      this.config.colores.encabezado);
    this.aplicarEstilo(estiloTitulo, "bold");
    this.escribirTexto(this.encabezado.titulo, x, ancho, y + estiloTitulo.tamano * 25.4 / 72, estiloTitulo);
    if (this.encabezado.subtitulo) {
      const estiloSubtitulo = this.resolverEstilo({ ...this.encabezado.estilo, ...this.encabezado.estiloSubtitulo },
        this.config.fuente.subtitulo, this.config.colores.subtitulo);
      this.aplicarEstilo(estiloSubtitulo);
      this.escribirTexto(this.encabezado.subtitulo, x, ancho, y + 11, estiloSubtitulo);
    }
    this.pdf.setDrawColor(220, 226, 232);
    this.pdf.line(margen + padding.izquierda, margen + alto - padding.abajo,
      this.anchoPagina - margen - padding.derecha, margen + alto - padding.abajo);
  }

  private dibujarPiePagina(pagina: number, paginas: number): void {
    const { margen } = this.config.pagina;
    const { alto, padding } = this.config.piePagina;
    const y = this.altoPagina - margen - alto + padding.arriba;
    const xIzquierda = margen + padding.izquierda;
    const xDerecha = this.anchoPagina - margen - padding.derecha;
    this.pdf.setDrawColor(220, 226, 232);
    this.pdf.line(xIzquierda, y, xDerecha, y);
    const estilo = this.resolverEstilo(this.piePagina.estilo, this.config.fuente.piePagina,
      this.config.colores.piePagina);
    this.aplicarEstilo(estilo);
    const yTexto = y + estilo.tamano * 25.4 / 72 + 2;
    const anchoTexto = xDerecha - xIzquierda - (this.piePagina.numeracion === false ? 0 : 18);
    if (this.piePagina.texto) this.escribirTexto(this.piePagina.texto, xIzquierda, anchoTexto, yTexto, estilo);
    if (this.piePagina.numeracion !== false) {
      this.pdf.text(`${pagina} / ${paginas}`, xDerecha, yTexto, { align: "right" });
    }
  }

  private asegurarEditable(): void {
    if (this.finalizado) throw new Error("El PDF ya fue generado");
  }

  private validarConfig(): void {
    const c = this.config;
    const valores = [c.pagina.margen, c.encabezado.alto, c.piePagina.alto,
      c.indices.altoFila, c.indices.espacioGrupo,
      ...Object.values(c.encabezado.padding), ...Object.values(c.contenido.padding),
      ...Object.values(c.piePagina.padding), c.tituloSeccion.espacioAntes, c.tituloSeccion.espacioDespues,
      c.tabla.paddingCelda, c.tabla.altoMinimoFila, c.tabla.espacioLeyenda, c.imagen.espacioLeyenda,
      c.row.espacio, c.row.espacioLeyenda,
      ...Object.values(c.fuente).filter((valor): valor is number => typeof valor === "number")];
    if (valores.some((n) => !Number.isFinite(n) || n < 0)
      || [c.fuente.titulo, c.fuente.subtitulo, c.fuente.cuerpo, c.fuente.piePagina,
        c.fuente.tituloSeccion, c.fuente.tabla, c.fuente.leyenda, c.fuente.interlineado].some((n) => n === 0)
      || c.indices.altoFila === 0
      || !c.caratula.titulo.trim() || !c.caratula.fechaEmision.trim()
      || !["centro", "izquierda"].includes(c.caratula.alineacion)
      || !["letras", "arabigos", "romanos"].includes(c.tituloSeccion.numeracion)
      || !["izquierda", "centro", "derecha"].includes(c.orientacionTexto)
      || !["izquierda", "centro", "derecha"].includes(c.orientacionLeyenda)
      || Object.values(c.colores).some((color) => color.length !== 3
        || color.some((canal) => !Number.isInteger(canal) || canal < 0 || canal > 255))
      || Object.values(c.agenda).some((color) => color.length !== 3
        || color.some((canal) => !Number.isInteger(canal) || canal < 0 || canal > 255))) {
      throw new Error("Config contiene medidas o tamaños de fuente inválidos");
    }
    const altoPagina = c.pagina.formato === "a4" ? 297 : 279.4;
    const anchoPagina = c.pagina.formato === "a4" ? 210 : 215.9;
    if (c.encabezado.padding.arriba + c.encabezado.padding.abajo >= c.encabezado.alto
      || c.piePagina.padding.arriba + c.piePagina.padding.abajo >= c.piePagina.alto
      || 2 * c.pagina.margen + c.encabezado.alto + c.piePagina.alto
        + c.contenido.padding.arriba + c.contenido.padding.abajo >= altoPagina
      || 2 * c.pagina.margen + c.contenido.padding.izquierda + c.contenido.padding.derecha >= anchoPagina) {
      throw new Error("Config no deja espacio suficiente para el contenido");
    }
  }
}
