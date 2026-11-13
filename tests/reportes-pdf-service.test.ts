import assert from "node:assert/strict";
import { test } from "node:test";
import { ReportesPdfService } from "../src/reportes-pdf-service.ts";

test("genera encabezado, contenido paginado y pie en todas las páginas", () => {
  const reporte = new ReportesPdfService({
    encabezado: { padding: { izquierda: 10 } },
    contenido: { padding: { izquierda: 10 } },
    piePagina: { padding: { derecha: 10 } },
    fuente: { familia: "helvetica", cuerpo: 11 },
  });
  reporte.agregarEncabezado({ titulo: "Reporte de prueba", subtitulo: "Periodo de ejemplo" });
  reporte.agregarPiePagina({ texto: "Global Crops" });
  reporte.agregarContenido(Array.from({ length: 180 }, (_, i) => `Registro ${i + 1}`).join("\n"));

  const pdf = reporte.generarBuffer().toString("latin1");
  const paginas = (pdf.match(/\/Type \/Page\b/g) ?? []).length;
  assert.ok(paginas > 3);
  assert.equal((pdf.match(/\(Reporte de prueba\)/g) ?? []).length, paginas);
  assert.equal((pdf.match(/\(Global Crops\)/g) ?? []).length, paginas - 1);
  assert.match(pdf, /\(1 \/ \d+\)/);
  assert.equal(reporte.config.contenido.padding.izquierda, 10);
  assert.equal(reporte.config.contenido.padding.derecha, 6);
  assert.deepEqual(reporte.generarBuffer(), Buffer.from(pdf, "latin1"));
});

test("rechaza una configuración sin área de contenido", () => {
  assert.throws(() => new ReportesPdfService({ contenido: { padding: { izquierda: 200 } } }),
    /espacio suficiente/);
});

test("numera títulos de sección con letras, números o romanos", () => {
  for (const [numeracion, esperado] of [["letras", "A."], ["arabigos", "1."], ["romanos", "I."]] as const) {
    const reporte = new ReportesPdfService({ tituloSeccion: { numeracion } });
    reporte.agregarTitulo("Alcance");
    assert.ok(reporte.generarBuffer().toString("latin1").includes(`(${esperado} Alcance)`));
  }
});

test("agrega tabla e imagen con leyendas y numeración independientes", () => {
  const reporte = new ReportesPdfService();
  reporte.agregarTabla({ encabezados: ["Tipo", "Valor"], filas: [["A", 12], ["B", 20]], leyenda: "Datos de prueba" });
  reporte.nuevaPagina();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGMUiephYGBgYgADAAtqAP7+mGImAAAAAElFTkSuQmCC", "base64");
  reporte.agregarImagen({ datos: png, formato: "PNG", leyenda: "Muestra visual" });
  const pdf = reporte.generarBuffer().toString("latin1");
  assert.match(pdf, /\(Tabla 1 - Datos de prueba\)/);
  assert.match(pdf, /\(Figura 1 - Muestra visual\)/);
  assert.equal((pdf.match(/\/Type \/Page\b/g) ?? []).length, 4);
});

test("mantiene la leyenda junto al final de una tabla que ocupa varias páginas", () => {
  const reporte = new ReportesPdfService();
  reporte.agregarTabla({
    encabezados: ["N.º", "Detalle"],
    filas: Array.from({ length: 90 }, (_, i) => [i + 1, `Registro ${i + 1}`]),
    leyenda: "Tabla extensa",
  });
  const pdf = reporte.generarBuffer().toString("latin1");
  const paginas = [...pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((match) => match[1]);
  assert.ok(paginas.length > 1);
  assert.ok(paginas.at(-1)?.includes("(Registro 90)"));
  assert.ok(paginas.at(-1)?.includes("(Tabla 1 - Tabla extensa)"));
  assert.ok(paginas.slice(2).every((pagina) => pagina.includes("(Detalle)")));
});

test("cada componente hereda el estilo del reporte y acepta cambios locales", () => {
  const reporte = new ReportesPdfService({
    colores: { cuerpo: [12, 34, 56] },
    fuente: { cuerpo: 12 },
    orientacionTexto: "centro",
  });
  reporte.agregarContenido("Texto global");
  reporte.agregarContenido("Texto local", {
    color: [200, 20, 30], fuente: "courier", tamano: 14, orientacion: "derecha",
  });
  const pdf = reporte.generarBuffer().toString("latin1");
  const global = pdf.split("BT").find((bloque) => bloque.includes("(Texto global) Tj"));
  const local = pdf.split("BT").find((bloque) => bloque.includes("(Texto local) Tj"));
  assert.ok(global?.includes("12 Tf"));
  assert.ok(local?.includes("14 Tf"));
  assert.notEqual(global?.match(/[\d.]+ [\d.]+ [\d.]+ rg/)?.[0],
    local?.match(/[\d.]+ [\d.]+ [\d.]+ rg/)?.[0]);
  assert.notEqual(global?.match(/[\d.]+ [\d.]+ Td/)?.[0],
    local?.match(/[\d.]+ [\d.]+ Td/)?.[0]);
});

test("oculta leyendas opcionales y Row agrupa texto, tabla e imagen", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGMUiephYGBgYgADAAtqAP7+mGImAAAAAElFTkSuQmCC", "base64");
  const reporte = new ReportesPdfService();
  reporte.agregarTitulo("Sección inicial", { indexable: false });
  reporte.agregarTabla({ encabezados: ["Dato"], filas: [["A"]], leyenda: "Oculta", mostrarLeyenda: false,
    indexable: false });
  reporte.agregarImagen({ datos: png, formato: "PNG", leyenda: "Oculta", mostrarLeyenda: false,
    indexable: false });
  reporte.nuevaPagina();
  reporte.agregarRow({
    indexable: false,
    leyenda: "Elementos agrupados",
    elementos: [
      { tipo: "texto", texto: "Texto de la fila" },
      { tipo: "tabla", encabezados: ["Valor"], filas: [[7]], leyenda: "Tabla interna" },
      { tipo: "imagen", datos: png, formato: "PNG", leyenda: "Figura interna" },
    ],
  });
  const pdf = reporte.generarBuffer().toString("latin1");
  assert.ok(!pdf.includes("(Tabla 1 - Oculta)"));
  assert.ok(!pdf.includes("(Figura 1 - Oculta)"));
  assert.ok(pdf.includes("(Texto de la fila)"));
  assert.ok(pdf.includes("(Tabla 2 - Tabla interna)"));
  assert.ok(pdf.includes("(Figura 2 - Figura interna)"));
  assert.ok(pdf.includes("(Sección 1 - Elementos agrupados)"));
  assert.equal((pdf.match(/\/Type \/Page\b/g) ?? []).length, 4);
});

test("Config deja títulos y body a la izquierda y leyendas centradas por defecto", () => {
  const posicionX = (pdf: string, texto: string): number => {
    const bloque = pdf.split("BT").filter((parte) => parte.includes(`(${texto}) Tj`)).at(-1);
    const x = bloque?.match(/([\d.]+) [\d.]+ Td/)?.[1];
    assert.ok(x, `No se encontró la posición de ${texto}`);
    return Number(x);
  };
  const crear = (orientacionLeyenda?: "izquierda" | "derecha") => {
    const reporte = new ReportesPdfService();
    reporte.agregarTitulo("Inicio");
    reporte.agregarContenido("Texto normal");
    reporte.agregarTabla({ encabezados: ["Dato"], filas: [["A"]], leyenda: "Muestra",
      orientacionLeyenda });
    return reporte.generarBuffer().toString("latin1");
  };
  const predeterminado = crear();
  const izquierda = crear("izquierda");
  const derecha = crear("derecha");
  assert.equal(posicionX(predeterminado, "A. Inicio"), posicionX(predeterminado, "Texto normal"));
  assert.ok(posicionX(izquierda, "Tabla 1 - Muestra")
    < posicionX(predeterminado, "Tabla 1 - Muestra"));
  assert.ok(posicionX(predeterminado, "Tabla 1 - Muestra")
    < posicionX(derecha, "Tabla 1 - Muestra"));
});

test("carátula sin header ni footer e índices solo con elementos indexables", () => {
  const reporte = new ReportesPdfService({ caratula: { titulo: "Carátula especial", fechaEmision: "13/11/2026" } });
  reporte.agregarEncabezado({ titulo: "Encabezado normal" });
  reporte.agregarPiePagina({ texto: "Pie normal" });
  reporte.agregarTitulo("Incluido");
  reporte.agregarTitulo("Excluido", { indexable: false });
  reporte.agregarTabla({ encabezados: ["Dato"], filas: [["A"]], leyenda: "Tabla incluida",
    mostrarLeyenda: false });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGMUiephYGBgYgADAAtqAP7+mGImAAAAAElFTkSuQmCC", "base64");
  reporte.agregarImagen({ datos: png, formato: "PNG", leyenda: "Figura excluida", indexable: false });
  const pdf = reporte.generarBuffer().toString("latin1");
  const paginas = [...pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((match) => match[1]);
  assert.ok(paginas[0].includes("(Carátula especial)"));
  assert.ok(paginas[0].includes("(Fecha de emisión: 13/11/2026)"));
  assert.ok(!paginas[0].includes("Encabezado normal"));
  assert.ok(!paginas[0].includes("Pie normal"));
  assert.ok(paginas[1].includes("(Tabla de Contenidos)"));
  assert.ok(paginas[1].includes("(A. Incluido)"));
  assert.ok(paginas[1].includes("(Tabla 1 - Tabla incluida)"));
  assert.ok(!paginas[1].includes("B. Excluido"));
  assert.ok(!paginas[1].includes("Figura excluida"));
  assert.ok(!paginas[0].includes("(1 /"));
  assert.ok(paginas[1].includes("(1 /"));
  assert.ok(paginas[2].includes("(B. Excluido)"));
});

test("reparte automáticamente los índices en más de una página", () => {
  const reporte = new ReportesPdfService();
  for (let i = 1; i <= 75; i++) reporte.agregarTitulo(`Apartado ${i}`);
  const pdf = reporte.generarBuffer().toString("latin1");
  const paginas = [...pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((match) => match[1]);
  const paginasIndice = paginas.slice(1).filter((pagina) => pagina.includes("(Tabla de Contenidos)"));
  assert.ok(paginasIndice.length >= 2);
  assert.ok(paginas[1 + paginasIndice.length].includes("(A. Apartado 1)"));
});

test("Chart.js se renderiza como PNG y puede insertarse como figura y en Row", () => {
  const reporte = new ReportesPdfService();
  const configuracion = { type: "line" as const,
    data: { labels: ["Ene", "Feb"], datasets: [{ label: "Prueba", data: [2, 5] }] } };
  const png = reporte.renderizarGrafico(configuracion, 320, 180);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  reporte.agregarGrafico({ configuracion, leyenda: "Gráfico individual" });
  reporte.nuevaPagina();
  reporte.agregarRow({ elementos: [{ tipo: "grafico", configuracion, leyenda: "Gráfico en fila" }] });
  const pdf = reporte.generarBuffer().toString("latin1");
  assert.ok(pdf.includes("(Figura 1 - Gráfico individual)"));
  assert.ok(pdf.includes("(Figura 2 - Gráfico en fila)"));
});
