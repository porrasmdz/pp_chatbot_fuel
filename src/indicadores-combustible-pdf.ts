import type { jsPDF } from "jspdf";
import type { ChartConfiguration } from "chart.js";
import type { DatosIndicadoresCombustible } from "./indicadores-combustible-service.js";
import type { Tabla } from "./reportes-pdf-service.js";

type Color = [number, number, number];
export type OpcionesIndicadoresPDF = {
  datos: DatosIndicadoresCombustible; startY: number; marginX: number; contentWidth: number;
  bottomY?: number; mostrarTitulo?: boolean;
  theme?: { primario?: Color; secundario?: Color; linea?: Color; fuente?: string };
  onNewPage?: () => number;
  onSubtitulo?: (titulo: string, startY: number) =>
    { endY: number; paginasAgregadas: number };
  renderChart: (config: ChartConfiguration, anchoPx: number, altoPx: number) => Uint8Array;
  onTable?: (tabla: Tabla, startY: number, x: number, ancho: number) =>
    { endY: number; paginasAgregadas: number };
};
export type ResultadoIndicadoresPDF = { endY: number; paginasAgregadas: number; graficos: number };

const ES = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 1 });
const MONEDA = new Intl.NumberFormat("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const valor = (n: number | null, unidad = "") => n === null || !Number.isFinite(n)
  ? "Sin datos suficientes" : `${ES.format(n)}${unidad}`;
const dinero = (n: number | null, unidad = "") => n === null || !Number.isFinite(n)
  ? "Sin datos suficientes" : `$${MONEDA.format(n)}${unidad}`;
const fecha = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;

/** Dibuja indicadores ya calculados en el documento recibido. */
export class IndicadoresCombustiblePDF {
  static render(doc: jsPDF, opciones: OpcionesIndicadoresPDF): ResultadoIndicadoresPDF {
    const { datos, marginX: x, contentWidth: ancho } = opciones;
    const bottom = opciones.bottomY ?? doc.internal.pageSize.getHeight() - 16;
    const tema = { primario: [29, 53, 87] as Color, secundario: [100, 116, 139] as Color,
      linea: [207, 217, 225] as Color, fuente: "helvetica", ...opciones.theme };
    let y = opciones.startY;
    let paginasAgregadas = 0;
    let graficos = 0;
    const pagina = () => { y = opciones.onNewPage ? opciones.onNewPage() : (doc.addPage(), opciones.startY);
      paginasAgregadas++; };
    const reservar = (alto: number) => { if (y + alto > bottom) pagina(); };
    const escribir = (texto: string, tamano = 8, color: Color = tema.secundario, negrita = false,
      espacio = 4.3) => {
      doc.setFont(tema.fuente, negrita ? "bold" : "normal");
      doc.setFontSize(tamano); doc.setTextColor(...color);
      for (const linea of doc.splitTextToSize(texto, ancho) as string[]) {
        reservar(espacio + 1);
        doc.text(linea, x, y + espacio);
        y += espacio;
      }
    };
    const subtitulo = (texto: string, indexable = true) => {
      if (indexable && opciones.onSubtitulo) {
        const resultado = opciones.onSubtitulo(texto, y);
        y = resultado.endY;
        paginasAgregadas += resultado.paginasAgregadas;
        return;
      }
      reservar(10); y += 5;
      escribir(texto, 10, tema.primario, true, 5);
    };
    escribir(datos.periodoDatos
      ? `Período evaluado: ${fecha(datos.periodoDatos.inicio)} – ${fecha(datos.periodoDatos.fin)}`
      : `Período solicitado: ${fecha(datos.periodo.inicio)} – ${fecha(datos.periodo.fin)}`, 9);
    if (datos.advertencias.length) escribir(datos.advertencias.join(" "), 7.5);
    y += 5;

    const espacio = 3;
    const anchoTarjeta = (ancho - 2 * espacio) / 3;
    const tarjetas = (titulo: string, metricas: Array<[string, string]>) => {
      subtitulo(titulo);
      for (let fila = 0; fila < Math.ceil(metricas.length / 3); fila++) {
        reservar(24);
        for (let col = 0; col < 3; col++) {
          const metrica = metricas[fila * 3 + col];
          if (!metrica) continue;
          const [etiqueta, cifra] = metrica;
          const cx = x + col * (anchoTarjeta + espacio);
          doc.setFillColor(246, 249, 251); doc.rect(cx, y, anchoTarjeta, 21, "F");
          doc.setFont(tema.fuente, "bold"); doc.setFontSize(7); doc.setTextColor(...tema.secundario);
          doc.text(etiqueta, cx + 3, y + 5, { maxWidth: anchoTarjeta - 6 });
          doc.setFontSize(cifra === "Sin datos suficientes" ? 8 : 11);
          doc.setTextColor(...tema.primario);
          doc.text(cifra, cx + 3, y + 13, { maxWidth: anchoTarjeta - 6 });
        }
        y += 24;
      }
    };
    tarjetas("RESUMEN DEL PERÍODO", [
      ["GASTO TOTAL", dinero(datos.resumenPeriodo?.gastoTotal ?? null)],
      ["GALONES REPOSTADOS", valor(datos.resumenPeriodo?.galonesTotal ?? null, " gal")],
      ["N.º DE REPOSTAJES", datos.resumenPeriodo ? String(datos.resumenPeriodo.repostajes) : "Sin datos suficientes"],
      ["PRECIO MEDIO / GALÓN", dinero(datos.resumenPeriodo?.precioMedioPorGalon ?? null, "/gal")],
      ["REPOSTAJE PROMEDIO", dinero(datos.resumenPeriodo?.gastoPromedioPorRepostaje ?? null)],
      ["VEHÍCULOS EVALUADOS", String(datos.resumen.vehiculosEvaluados)],
    ]);
    tarjetas("CONTROL DE PRESUPUESTO MENSUAL", [
      ["PRESUPUESTO CONFIGURADO", dinero(datos.controlPresupuesto?.presupuesto ?? null)],
      ["PRESUPUESTO UTILIZADO", datos.controlPresupuesto?.porcentajeUtilizado === null
        || datos.controlPresupuesto?.porcentajeUtilizado === undefined ? "Sin datos suficientes"
        : `${ES.format(datos.controlPresupuesto.porcentajeUtilizado * 100)} %`],
      ["SALDO DISPONIBLE", dinero(datos.controlPresupuesto?.saldoDisponible ?? null)],
      ["VALIDADOR PRESUPUESTO", datos.controlPresupuesto?.validador ?? "Sin datos suficientes"],
    ]);
    tarjetas("RECORRIDO Y RENDIMIENTO GENERAL", [
      ["KM RECORRIDOS", valor(datos.resumen.kmRecorridos, " km")],
      ["KM RECORRIDOS PROMEDIO", valor(datos.recorridoGeneral?.kmPromedio ?? null, " km")],
      ["KM / GALÓN (EST.)", valor(datos.resumen.kmPorGalon, " km/gal")],
      ["KM / DÓLAR (EST.)", valor(datos.recorridoGeneral?.kmPorDolar ?? null, " km/$")],
      ["COSTO POR KM (EST.)", dinero(datos.resumen.costoPorKm, "/km")],
      ["COSTO POR 100 KM", dinero(datos.recorridoGeneral?.costoPor100Km ?? null)],
    ]);
    escribir("El rendimiento es una aproximación sobre el promedio de todos los galones repostados.", 7.3);

    const agregarGrafico = (titulo: string, config: ChartConfiguration, anchoPx: number, altoPx: number) => {
      const altoDeseado = altoPx * ancho / anchoPx;
      const altoMaximo = bottom - opciones.startY - 22;
      if (y + Math.min(altoDeseado, altoMaximo) + 17 > bottom) pagina();
      subtitulo(titulo);
      const alto = Math.min(altoDeseado, bottom - y - 5);
      if (alto <= 0) throw new Error(`No hay espacio para el gráfico ${titulo}`);
      const altoLienzo = Math.max(1, Math.round(alto * anchoPx / ancho));
      const imagen = opciones.renderChart(config, anchoPx, altoLienzo);
      doc.addImage(imagen, "PNG", x, y, ancho, alto);
      y += alto + 5;
      graficos++;
    };
    const paleta = ["#1d3557", "#b16f3d", "#39876d", "#8b5f9b", "#41849c", "#a4675b", "#797f3d", "#576a98"];
    const fechas = datos.periodoDatos
      ? (datos.promediosDiarios ?? []).map(p => p.fecha) : [];
    const graficarLineas = (titulo: string, campo: "kmPorGalon" | "costoPorKm") => {
      const vehiculos = datos.vehiculos;
      if (!vehiculos.length || !fechas.length
        || !vehiculos.some(v => v.serieDiaria?.some(p => p[campo] !== null))) {
        subtitulo(titulo);
        escribir(`Sin datos suficientes para graficar ${titulo.toLocaleLowerCase("es")}.`, 8);
        return;
      }
      const anchoPx = 1000;
      const tamanoLeyenda = 12;
      const anchoLeyendas = vehiculos.reduce((total, v) => total + v.placa.length * tamanoLeyenda * 0.65 + 42, 0);
      const filasLeyenda = Math.max(1, Math.ceil(anchoLeyendas / (anchoPx - 80)));
      const altoPx = Math.round((55 + filasLeyenda * 5.2) * anchoPx / ancho);
      const config: ChartConfiguration<"line"> = { type: "line", data: {
        labels: fechas.map(f => fecha(f).slice(0, 5)),
        datasets: vehiculos.map((v, indice) => ({ label: v.placa,
          data: fechas.map(f => v.serieDiaria.find(p => p.fecha === f)?.[campo] ?? null),
          borderColor: indice < paleta.length ? paleta[indice] : `hsl(${Math.round((indice * 137.508) % 360)}, 48%, 40%)`,
          backgroundColor: indice < paleta.length ? paleta[indice] : `hsl(${Math.round((indice * 137.508) % 360)}, 48%, 40%)`,
          spanGaps: false, tension: 0, pointRadius: 2, borderWidth: 2 })) },
        options: { responsive: false, animation: false,
          plugins: { legend: { position: "bottom", labels: { font: { size: tamanoLeyenda }, padding: 12,
            boxWidth: 13 } } },
          scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 16, autoSkip: true,
            maxRotation: 0 } },
            y: { beginAtZero: true, title: { display: true,
              text: campo === "kmPorGalon" ? "km/gal" : "$/km" } } } } };
      agregarGrafico(titulo, config, anchoPx, altoPx);
    };
    graficarLineas("Rendimiento estimado por vehículo (km/gal)", "kmPorGalon");
    graficarLineas("Costo por kilómetro por vehículo ($/km)", "costoPorKm");
    if (fechas.length) escribir("Cada línea muestra el acumulado al cierre del día; sin un repostaje nuevo, el valor se mantiene.", 7.3);

    const graficarPromedioDiario = (titulo: string, campo: "kmPorGalon" | "costoPorKm", color: string) => {
      const puntos = datos.promediosDiarios ?? [];
      if (!puntos.some(p => p[campo] !== null)) {
        subtitulo(titulo);
        escribir(`No hay datos suficientes para calcular ${titulo.toLocaleLowerCase("es")}.`, 8);
        return;
      }
      const anchoPx = 1000;
      const config: ChartConfiguration<"bar"> = { type: "bar", data: {
          labels: puntos.map(p => fecha(p.fecha).slice(0, 5)),
          datasets: [{ data: puntos.map(p => p[campo]), backgroundColor: color,
            borderRadius: 2, maxBarThickness: 32 }] },
          options: { responsive: false, animation: false,
            layout: { padding: { top: 20, right: 10 } },
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: { x: { grid: { display: false }, ticks: { font: { size: 11 },
              autoSkip: true, maxTicksLimit: 20, maxRotation: 0 } },
              y: { beginAtZero: true, title: { display: true,
                text: campo === "kmPorGalon" ? "km/gal" : "$/km" } } } },
          plugins: [{ id: "valor-promedio", afterDatasetsDraw(chart) {
            const ctx = chart.ctx;
            ctx.save(); ctx.fillStyle = "#273548"; ctx.font = "11px Arial";
            for (const [indice, barra] of chart.getDatasetMeta(0).data.entries()) {
              const n = puntos[indice][campo];
              if (n !== null) ctx.fillText(campo === "costoPorKm" ? MONEDA.format(n) : ES.format(n),
                barra.x - 10, barra.y - 6);
            }
            ctx.restore();
          } }],
        };
      agregarGrafico(titulo, config, anchoPx, 320);
    };
    graficarPromedioDiario("Evolución del rendimiento promedio diario (km/gal)", "kmPorGalon", "#265c82");
    graficarPromedioDiario("Evolución del costo promedio diario ($/km)", "costoPorKm", "#ae6f2d");
    if (fechas.length) escribir("Cada barra es el promedio de los vehículos con datos suficientes, acumulado hasta ese día.", 7.3);

    if (datos.vehiculos.length) reservar(40);
    subtitulo("Detalle por vehículo");
    if (datos.vehiculos.length) {
      y += 7;
      const tabla: Tabla = {
        encabezados: ["Placa", "Empleado", "Km inicial", "Km final", "Km recorridos",
          "Validador", "Galones", "Km/gal", "Km/$", "Costo/km"],
        filas: datos.vehiculos.map(v => [v.placa, v.empleado ?? "No informado",
          valor(v.kilometrajeInicial, " km"), valor(v.kilometrajeFinal, " km"),
          valor(v.kmRecorridos, " km"), v.validadorKilometraje,
          valor(v.galonesRepostados, " gal"), valor(v.kmPorGalon),
          valor(v.kmPorDolar), dinero(v.costoPorKm)]),
        mostrarLeyenda: false, indexable: false, paddingCelda: 0.6,
        altoMinimoFila: 7, estilo: { tamano: 6.4, fuente: tema.fuente },
        estiloEncabezado: { tamano: 6.4, fuente: tema.fuente },
      };
      if (opciones.onTable) {
        const resultado = opciones.onTable(tabla, y, x, ancho);
        y = resultado.endY;
        paginasAgregadas += resultado.paginasAgregadas;
      } else {
        for (const [indice, fila] of [tabla.encabezados, ...tabla.filas.map(fila => fila.map(String))].entries()) {
          const anchoCelda = ancho / tabla.encabezados.length;
          doc.setFont(tema.fuente, indice === 0 ? "bold" : "normal");
          doc.setFontSize(6.4);
          const celdas = fila.map(texto => doc.splitTextToSize(texto, anchoCelda - 1.2) as string[]);
          const altura = Math.max(7, Math.max(...celdas.map(celda => celda.length)) * 3.2 + 1.2);
          reservar(altura);
          if (indice === 0) doc.setFillColor(232, 239, 247);
          else doc.setFillColor(255, 255, 255);
          doc.setDrawColor(...tema.linea);
          for (let columna = 0; columna < tabla.encabezados.length; columna++) {
            const cx = x + columna * anchoCelda;
            doc.rect(cx, y, anchoCelda, altura, "FD");
            doc.setFont(tema.fuente, indice === 0 ? "bold" : "normal");
            doc.setFontSize(6.4); doc.setTextColor(...tema.primario);
            for (const [linea, texto] of celdas[columna].entries()) doc.text(texto, cx + 0.6, y + 3.5 + linea * 3.2);
          }
          y += altura;
        }
      }
      y += 3;
    }
    subtitulo("¿Cómo está rindiendo el combustible?");
    for (const conclusion of datos.interpretaciones) escribir(`• ${conclusion}`, 8);
    if (!datos.vehiculos.length) escribir("Sin datos suficientes para calcular el rendimiento del período.", 8);
    return { endY: y, paginasAgregadas, graficos };
  }
}
