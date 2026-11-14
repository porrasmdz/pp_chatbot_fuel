import type { jsPDF } from "jspdf";

export type ColorAgenda = [number, number, number];
export type TemaAgenda = {
  primario: ColorAgenda;
  secundario: ColorAgenda;
  linea: ColorAgenda;
  fondoSuave: ColorAgenda;
  alerta: ColorAgenda;
  hoy: ColorAgenda;
  fuente: string;
};

export type EventoAgenda = {
  idRegistro?: string;
  placa?: string;
  empleado?: string;
  fecha?: string;
  hora?: string;
  kilometraje?: number;
  valorRecarga?: number;
  estacion?: string;
  numeroFactura?: string;
  tiposAlerta?: readonly string[];
};

export type DiaAgenda = {
  fecha?: string;
  numeroDia?: number;
  diaSemana?: string;
  repostadores?: readonly string[];
  repostadoresFueraDeJornada?: readonly string[];
  repostadoresMasDeUnRepostaje?: readonly string[];
  repostadoresPicoRecarga?: readonly string[];
  validadores?: Readonly<Record<string, string>>;
  tieneAlertas?: boolean;
  cantidadAlertas?: number;
  eventos?: readonly EventoAgenda[];
};

export type DatosCalendarioAgenda = {
  mes: number;
  anio: number;
  nombreMes?: string;
  totalDias?: number;
  dias: readonly DiaAgenda[];
};

export type OpcionesCalendarioAgenda = {
  calendario?: DatosCalendarioAgenda;
  mes?: number;
  anio?: number;
  periodo?: { inicio: string; fin: string };
  startY: number;
  marginX: number;
  contentWidth: number;
  bottomY?: number;
  theme?: Partial<TemaAgenda>;
  /** Permite que la plantilla dibuje su encabezado al crear una página. */
  onNewPage?: () => number;
};

export type ResultadoAgenda = { endY: number; paginasAgregadas: number };
export const ALTO_MINICALENDARIO = 68;

type LineaAgenda = { tipo: "evento" | "identidad" | "detalle" | "alerta" | "vacia"; texto: string; valor?: string };

const DIAS = ["LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO", "DOMINGO"];
const TEMA_PREDETERMINADO: TemaAgenda = {
  primario: [29, 53, 87],
  secundario: [100, 116, 139],
  linea: [207, 217, 225],
  fondoSuave: [246, 249, 251],
  alerta: [188, 111, 45],
  hoy: [177, 56, 61],
  fuente: "helvetica",
};
const ALTO_MINIMO_DIA = 45;
const ALTO_CABECERA_DIA = 11;
const ALTO_RENGLON = 4.5;
const ESPACIO_DIAS = 8;
const ESPACIO_COLUMNAS = 6;

/** Dibuja una agenda editorial en una instancia jsPDF existente. No obtiene ni modifica datos. */
export class CalendarioAgendaPDF {
  static render(doc: jsPDF, opciones: OpcionesCalendarioAgenda): ResultadoAgenda {
    const hoy = new Date();
    const mes = opciones.calendario?.mes ?? opciones.mes ?? hoy.getMonth() + 1;
    const anio = opciones.calendario?.anio ?? opciones.anio ?? hoy.getFullYear();
    if (!Number.isInteger(mes) || mes < 1 || mes > 12 || !Number.isInteger(anio) || anio < 1 || anio > 9999) {
      throw new Error("Mes o año inválido para la agenda");
    }
    const totalDias = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const mesClave = `${anio}-${String(mes).padStart(2, "0")}`;
    const numeroInicio = opciones.periodo?.inicio.startsWith(mesClave)
      ? Number(opciones.periodo.inicio.slice(8, 10)) : opciones.periodo && opciones.periodo.inicio > `${mesClave}-01`
        ? totalDias + 1 : 1;
    const numeroFin = opciones.periodo?.fin.startsWith(mesClave)
      ? Number(opciones.periodo.fin.slice(8, 10)) : opciones.periodo && opciones.periodo.fin < `${mesClave}-01`
        ? 0 : totalDias;
    if (numeroInicio > numeroFin || numeroInicio < 1 || numeroFin > totalDias) {
      throw new Error("El período no incluye días válidos de este mes para la agenda");
    }
    const nombreMes = opciones.calendario?.nombreMes?.trim()
      || new Intl.DateTimeFormat("es", { month: "long", timeZone: "UTC" })
        .format(new Date(Date.UTC(anio, mes - 1, 1))).toUpperCase();
    const tema = { ...TEMA_PREDETERMINADO, ...opciones.theme };
    const bottomY = opciones.bottomY ?? doc.internal.pageSize.getHeight() - 16;
    if (opciones.contentWidth <= 2 * ESPACIO_COLUMNAS + 70
      || bottomY - opciones.startY < ALTO_MINICALENDARIO * opciones.contentWidth / 112 + ALTO_MINIMO_DIA) {
      throw new Error("Área insuficiente para la agenda mensual");
    }
    const diasPorNumero = new Map<number, DiaAgenda>();
    for (const dia of opciones.calendario?.dias ?? []) {
      const numero = dia.numeroDia ?? Number(dia.fecha?.slice(8, 10));
      if (Number.isInteger(numero) && numero >= 1 && numero <= totalDias) diasPorNumero.set(numero, dia);
    }
    const diasConAlertas = new Set<number>([...diasPorNumero].filter(([, dia]) =>
      dia.tieneAlertas === true || (dia.cantidadAlertas ?? 0) > 0).map(([numero]) => numero));

    const anchoColumna = (opciones.contentWidth - ESPACIO_COLUMNAS) / 2;
    let paginasAgregadas = 0;
    let top = opciones.startY;
    let inicioAgenda = CalendarioAgendaPDF.dibujarParteSuperior(doc, opciones.marginX, top,
      opciones.contentWidth, mes, anio, nombreMes, totalDias, diasConAlertas, hoy, tema, true);
    let y = inicioAgenda;

    const nuevaPagina = () => {
      top = opciones.onNewPage ? opciones.onNewPage() : (doc.addPage(), opciones.startY);
      paginasAgregadas++;
      inicioAgenda = CalendarioAgendaPDF.dibujarParteSuperior(doc, opciones.marginX, top,
        opciones.contentWidth, mes, anio, nombreMes, totalDias, diasConAlertas, hoy, tema, false);
      y = inicioAgenda;
    };

    const diasPreparados = [];
    for (let numero = numeroInicio; numero <= numeroFin; numero++) {
      const dia = diasPorNumero.get(numero);
      const fecha = new Date(Date.UTC(anio, mes - 1, numero));
      const semana = DIAS[(fecha.getUTCDay() + 6) % 7];
      const lineas = CalendarioAgendaPDF.prepararLineas(doc, dia, anchoColumna, tema);
      diasPreparados.push({ numero, semana, lineas });
    }

    for (let indice = 0; indice < diasPreparados.length; indice += 2) {
      const pareja = diasPreparados.slice(indice, indice + 2);
      const avances = pareja.map(() => 0);
      while (pareja.some((dia, columna) => avances[columna] < dia.lineas.length)) {
        const restantes = pareja.map((dia, columna) => dia.lineas.length - avances[columna]);
        const altoCompleto = Math.max(ALTO_MINIMO_DIA,
          ...restantes.map(cantidad => ALTO_CABECERA_DIA + cantidad * ALTO_RENGLON + 2));
        const capacidadPagina = bottomY - inicioAgenda;
        const disponible = bottomY - y;
        if (altoCompleto <= capacidadPagina && altoCompleto > disponible) {
          nuevaPagina();
          continue;
        }
        if (disponible < ALTO_MINIMO_DIA) {
          nuevaPagina();
          continue;
        }
        const maxLineas = Math.floor((disponible - ALTO_CABECERA_DIA - 2) / ALTO_RENGLON);
        if (maxLineas < 1) {
          nuevaPagina();
          continue;
        }
        const cantidades = restantes.map(cantidad => Math.min(cantidad, maxLineas));
        const altoFila = Math.max(ALTO_MINIMO_DIA,
          ...cantidades.map(cantidad => ALTO_CABECERA_DIA + cantidad * ALTO_RENGLON + 2));
        for (const [columna, dia] of pareja.entries()) {
          if (cantidades[columna] === 0) continue;
          const x = opciones.marginX + columna * (anchoColumna + ESPACIO_COLUMNAS);
          CalendarioAgendaPDF.dibujarDia(doc, x, y, anchoColumna, altoFila, dia.numero,
            avances[columna] > 0 ? `${dia.semana} · CONT.` : dia.semana,
            dia.lineas.slice(avances[columna], avances[columna] + cantidades[columna]),
            diasConAlertas.has(dia.numero), tema);
          avances[columna] += cantidades[columna];
        }
        y += altoFila + ESPACIO_DIAS;
      }
    }
    return { endY: Math.min(y, bottomY), paginasAgregadas };
  }

  private static dibujarParteSuperior(doc: jsPDF, x: number, y: number, ancho: number,
    mes: number, anio: number, nombreMes: string, totalDias: number, diasConAlertas: Set<number>,
    hoy: Date, tema: TemaAgenda, primero: boolean): number {
    if (!primero) {
      return y;
    }

    const anchoMini = ancho;
    const xMini = x;
    const escala = anchoMini / 112;
    doc.setFillColor(...tema.primario);
    doc.rect(xMini, y, anchoMini, 9 * escala, "F");
    doc.setFont(tema.fuente, "bold");
    doc.setFontSize(9 * escala);
    doc.setTextColor(255, 255, 255);
    doc.text(`${nombreMes} ${anio}`, xMini + anchoMini / 2, y + 6 * escala, { align: "center" });
    doc.setFontSize(7.5 * escala);
    doc.setTextColor(...tema.secundario);
    const diasCortos = ["L", "M", "X", "J", "V", "S", "D"];
    const paso = (anchoMini - 8) / 7;
    const xDias = xMini + 4;
    for (let columna = 0; columna < 7; columna++) {
      doc.text(diasCortos[columna], xDias + (columna + 0.5) * paso, y + 16 * escala,
        { align: "center" });
    }
    const desplazamiento = (new Date(Date.UTC(anio, mes - 1, 1)).getUTCDay() + 6) % 7;
    for (let numero = 1; numero <= totalDias; numero++) {
      const posicion = desplazamiento + numero - 1;
      const columna = posicion % 7;
      const fila = Math.floor(posicion / 7);
      const cx = xDias + (columna + 0.5) * paso;
      const cy = y + (23 + fila * 7) * escala;
      const esHoy = hoy.getFullYear() === anio && hoy.getMonth() + 1 === mes && hoy.getDate() === numero;
      doc.setTextColor(...(esHoy ? tema.hoy : tema.primario));
      doc.setFont(tema.fuente, esHoy ? "bold" : "normal");
      doc.setFontSize(8 * escala);
      doc.text(String(numero), cx, cy, { align: "center" });
      if (diasConAlertas.has(numero)) {
        doc.setFillColor(...tema.alerta);
        doc.circle(cx, cy + 1.8 * escala, 0.55 * escala, "F");
      }
    }
    return y + ALTO_MINICALENDARIO * escala;
  }

  private static prepararLineas(doc: jsPDF, dia: DiaAgenda | undefined,
    anchoColumna: number, tema: TemaAgenda): LineaAgenda[] {
    const eventos = [...(dia?.eventos ?? [])].sort((a, b) =>
      (a.hora ?? "").localeCompare(b.hora ?? "") || (a.idRegistro ?? "").localeCompare(b.idRegistro ?? ""));
    const lineas: LineaAgenda[] = [];
    for (const evento of eventos) {
      doc.setFont(tema.fuente, "bold");
      doc.setFontSize(7.4);
      const principal = evento.hora || "REPOSTAJE";
      const valor = typeof evento.valorRecarga === "number" && Number.isFinite(evento.valorRecarga)
        ? `$${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          .format(evento.valorRecarga)}` : undefined;
      const anchoPrincipal = anchoColumna - 18 - (valor ? doc.getTextWidth(valor) : 0);
      const fragmentos = doc.splitTextToSize(principal, Math.max(12, anchoPrincipal)) as string[];
      lineas.push({ tipo: "evento", texto: fragmentos[0], valor });
      for (const fragmento of fragmentos.slice(1)) lineas.push({ tipo: "detalle", texto: fragmento });
      const identidad = [evento.placa, evento.empleado?.trim()].filter(Boolean).join(" · ");
      if (identidad) {
        doc.setFont(tema.fuente, "normal");
        doc.setFontSize(6.9);
        for (const [indice, fragmento] of (doc.splitTextToSize(identidad, anchoColumna - 17) as string[]).entries()) {
          lineas.push({ tipo: indice === 0 ? "identidad" : "detalle", texto: fragmento });
        }
      }
      for (const alerta of evento.tiposAlerta ?? []) {
        const etiqueta = CalendarioAgendaPDF.etiquetaAlerta(alerta);
        doc.setFont(tema.fuente, "normal");
        doc.setFontSize(6.9);
        for (const fragmento of doc.splitTextToSize(etiqueta, anchoColumna - 27) as string[]) {
          lineas.push({ tipo: "alerta", texto: fragmento });
        }
      }
      lineas.push({ tipo: "vacia", texto: "" });
    }
    while (lineas.length < 7) lineas.push({ tipo: "vacia", texto: "" });
    return lineas;
  }

  private static etiquetaAlerta(codigo: string): string {
    const etiquetas: Record<string, string> = {
      REPOSTAJE_VIERNES: "Repostaje en viernes",
      FUERA_DE_JORNADA: "Fuera de jornada",
      REPOSTAJE_FUERA_DE_JORNADA: "Fuera de jornada",
      MAS_DE_UN_REPOSTAJE: "Más de un repostaje",
      MULTIPLES_REPOSTAJES: "Más de un repostaje",
      PICO_RECARGA: "Pico de recarga",
    };
    return etiquetas[codigo] ?? codigo.replaceAll("_", " ").toLocaleLowerCase("es");
  }

  private static dibujarDia(doc: jsPDF, x: number, y: number, ancho: number, alto: number,
    numero: number, diaSemana: string, lineas: LineaAgenda[], tieneAlertas: boolean, tema: TemaAgenda): void {
    doc.setFillColor(...tema.fondoSuave);
    doc.rect(x + ancho - 12, y + ALTO_CABECERA_DIA, 12, alto - ALTO_CABECERA_DIA, "F");
    doc.setFont(tema.fuente, "normal");
    doc.setFontSize(15);
    doc.setTextColor(...tema.primario);
    doc.text(String(numero), x + 1, y + 7.5);
    doc.setFont(tema.fuente, "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...tema.secundario);
    doc.text(diaSemana, x + 13, y + 6.8);
    doc.setDrawColor(...tema.primario);
    doc.setLineWidth(0.24);
    doc.line(x + 35, y + 8, x + ancho - 2, y + 8);
    if (tieneAlertas) {
      doc.setFillColor(...tema.alerta);
      doc.circle(x + ancho - 3.2, y + 4.2, 1.25, "F");
    }
    const xRenglon = x + 11;
    const yBase = y + ALTO_CABECERA_DIA + 3.2;
    doc.setDrawColor(...tema.linea);
    doc.setLineWidth(0.14);
    const cantidadRenglones = Math.floor((alto - ALTO_CABECERA_DIA - 2) / ALTO_RENGLON);
    for (let i = 0; i < cantidadRenglones; i++) {
      const yLinea = yBase + i * ALTO_RENGLON + 0.9;
      doc.line(xRenglon, yLinea, x + ancho - 2, yLinea);
    }
    for (const [indice, linea] of lineas.entries()) {
      const yTexto = yBase + indice * ALTO_RENGLON - 0.1;
      if (linea.tipo === "evento") {
        doc.setFont(tema.fuente, "bold");
        doc.setFontSize(7.4);
        doc.setTextColor(...tema.primario);
        doc.text(linea.texto, xRenglon + 1, yTexto);
        if (linea.valor) doc.text(linea.valor, x + ancho - 2, yTexto, { align: "right" });
      } else if (linea.tipo === "identidad" || linea.tipo === "detalle" || linea.tipo === "alerta") {
        doc.setFont(tema.fuente, linea.tipo === "identidad" ? "bold" : "normal");
        doc.setFontSize(6.9);
        doc.setTextColor(...(linea.tipo === "alerta" ? tema.alerta : tema.secundario));
        doc.text(linea.tipo === "alerta" ? `• ${linea.texto}` : linea.texto, xRenglon + 5, yTexto);
      }
    }
  }
}
