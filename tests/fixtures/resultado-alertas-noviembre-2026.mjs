import { calendarioAgendaNoviembre2026 } from "./calendario-agenda-noviembre-2026.mjs";

const calendario = structuredClone(calendarioAgendaNoviembre2026);
for (const evento of calendario.dias[15].eventos) evento.tiposAlerta = ["MULTIPLES_REPOSTAJES"];

let filaMatriz = 2;
const referencias = new Map();
for (const dia of calendario.dias) {
  for (const evento of dia.eventos) {
    referencias.set(`${dia.fecha}_${evento.hora}_${evento.placa}`, {
      idRegistro: evento.idRegistro, filaMatriz: filaMatriz++, placa: evento.placa,
      fecha: evento.fecha, hora: evento.hora, kilometraje: evento.kilometraje,
      valorRecarga: evento.valorRecarga, estacion: evento.estacion,
      numeroFactura: evento.numeroFactura,
    });
  }
}
const ref = (fecha, hora, placa) => referencias.get(`${fecha}_${hora}_${placa}`);
const r06 = ref("2026-11-06", "10:00", "TEST-001");
const r09 = ref("2026-11-09", "05:30", "TEST-001");
const r13 = ref("2026-11-13", "12:00", "TEST-001");
const r16a = ref("2026-11-16", "08:00", "TEST-002");
const r16b = ref("2026-11-16", "15:00", "TEST-002");
const r20 = ref("2026-11-20", "19:00", "TEST-002");
const todas = [r06, r09, r13, r16a, r16b, r20];

const base = (id, tipo, alcance, fecha, placa, detalles, repostajes, descripcion) => ({
  id, tipo, alcance, fecha, hora: alcance === "REPOSTAJE" ? repostajes[0]?.hora ?? null : null,
  placa, empleado: placa ? "USER PRUEBA" : null, descripcion,
  origen: tipo === "PICO_RECARGA" ? "PROMEDIOS_REPOSTAJE" :
    alcance === "GLOBAL" || alcance === "VEHICULO" ? "Indicadores" : "Calendario",
  detalles, repostajes,
});

export const resultadoAlertasNoviembre2026 = {
  fechaGeneracion: "2026-11-30T18:00:00-05:00",
  periodo: { inicio: "2026-11-01", fin: "2026-11-30" },
  resumen: {
    totalAlertas: 9, totalVehiculosConAlertas: 2, totalDiasConAlertas: 5,
    sinHistorialSuficiente: 0,
    porTipo: {
      REPOSTAJE_VIERNES: 3, FUERA_DE_JORNADA: 2, MULTIPLES_REPOSTAJES: 1,
      PICO_RECARGA: 1, KILOMETRAJE_EN_LIMITE: 0, KILOMETRAJE_EXCEDIDO: 1,
      PRESUPUESTO_EXCEDIDO: 1,
    },
    porPlaca: {
      "TEST-001": { totalAlertas: 5 },
      "TEST-002": { totalAlertas: 3 },
    },
  },
  calendario,
  alertas: [
    base("viernes-06", "REPOSTAJE_VIERNES", "DIA", "2026-11-06", "TEST-001", {}, [r06],
      "Se registró un repostaje en viernes."),
    base("jornada-09", "FUERA_DE_JORNADA", "REPOSTAJE", "2026-11-09", "TEST-001",
      { horaInicioPermitida: "06:00", horaFinPermitida: "17:00" }, [r09],
      "El repostaje ocurrió antes del inicio de la jornada permitida."),
    base("viernes-13", "REPOSTAJE_VIERNES", "DIA", "2026-11-13", "TEST-001", {}, [r13],
      "Se registró un repostaje en viernes."),
    base("pico-13", "PICO_RECARGA", "REPOSTAJE", "2026-11-13", "TEST-001",
      { valorRecarga: 180, promedioUltimas5: 120, limitePermitido: 150, porcentajeExceso: 20 }, [r13],
      "La recarga superó el límite calculado con los cinco repostajes anteriores."),
    base("multiples-16", "MULTIPLES_REPOSTAJES", "DIA", "2026-11-16", "TEST-002",
      { cantidadRepostajes: 2 }, [r16b, r16a],
      "El vehículo registró dos repostajes en el mismo día."),
    base("viernes-20", "REPOSTAJE_VIERNES", "DIA", "2026-11-20", "TEST-002", {}, [r20],
      "Se registró un repostaje en viernes."),
    base("jornada-20", "FUERA_DE_JORNADA", "REPOSTAJE", "2026-11-20", "TEST-002",
      { horaInicioPermitida: "06:00", horaFinPermitida: "17:00" }, [r20],
      "El repostaje ocurrió después del final de la jornada permitida."),
    base("kilometraje-test-001", "KILOMETRAJE_EXCEDIDO", "VEHICULO", null, "TEST-001",
      { periodoEvaluado: { inicio: "2026-11-01", fin: "2026-11-30" },
        kilometrajeInicial: 14600, kilometrajeFinal: 15300, kmRecorridos: 700,
        limiteMinimo: 100, limiteMaximo: 600 }, [r06, r09, r13],
      "El recorrido del vehículo superó el máximo permitido en el período."),
    base("presupuesto-global", "PRESUPUESTO_EXCEDIDO", "GLOBAL", null, null,
      { periodoEvaluado: { inicio: "2026-11-01", fin: "2026-11-30" },
        presupuestoConfigurado: 600, gastoTotal: 665, excesoDolares: 65,
        desglosePorPlaca: {
          "TEST-001": { gasto: 375, cantidadRepostajes: 3 },
          "TEST-002": { gasto: 290, cantidadRepostajes: 3 },
        } }, todas,
      "El gasto total del período superó el presupuesto configurado."),
  ],
  erroresLectura: [],
  erroresConciliacion: [],
};

resultadoAlertasNoviembre2026.alertas[3].repostajesAnteriores = [100, 110, 120, 130, 140]
  .map((valorRecarga, indice) => ({
    idRegistro: `TEST-001_2026-10-${String(27 + indice).padStart(2, "0")}_09:00_HIST-${indice + 1}`,
    placa: "TEST-001", fecha: `2026-10-${String(27 + indice).padStart(2, "0")}`,
    hora: "09:00", kilometraje: 13500 + indice * 100, valorRecarga,
    estacion: "ESTACIÓN QA PRUEBAS", numeroFactura: `HIST-${indice + 1}`,
  }));
