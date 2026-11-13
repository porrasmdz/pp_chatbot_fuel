const empleado = "USER PRUEBA";
const eventosPorFecha = new Map([
  ["2026-11-06", [{ hora: "10:00", placa: "TEST-001", valorRecarga: 110,
    tiposAlerta: ["REPOSTAJE_VIERNES"] }]],
  ["2026-11-09", [{ hora: "05:30", placa: "TEST-001", valorRecarga: 85,
    tiposAlerta: ["FUERA_DE_JORNADA"] }]],
  ["2026-11-13", [{ hora: "12:00", placa: "TEST-001", valorRecarga: 180,
    tiposAlerta: ["REPOSTAJE_VIERNES", "PICO_RECARGA"] }]],
  ["2026-11-16", [
    { hora: "15:00", placa: "TEST-002", valorRecarga: 70,
      tiposAlerta: ["MAS_DE_UN_REPOSTAJE"] },
    { hora: "08:00", placa: "TEST-002", valorRecarga: 100, tiposAlerta: [] },
  ]],
  ["2026-11-20", [{ hora: "19:00", placa: "TEST-002", valorRecarga: 120,
    tiposAlerta: ["REPOSTAJE_VIERNES", "FUERA_DE_JORNADA"] }]],
]);

const diasSemana = ["DOMINGO", "LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO"];

export const calendarioAgendaNoviembre2026 = {
  mes: 11,
  anio: 2026,
  nombreMes: "NOVIEMBRE",
  totalDias: 30,
  dias: Array.from({ length: 30 }, (_, indice) => {
    const numeroDia = indice + 1;
    const fecha = `2026-11-${String(numeroDia).padStart(2, "0")}`;
    const eventos = (eventosPorFecha.get(fecha) ?? []).map((evento, numero) => ({
      idRegistro: `${evento.placa}_${fecha}_${evento.hora}_${numero + 1}`,
      empleado,
      fecha,
      kilometraje: 14000 + numeroDia * 100 + numero,
      estacion: "ESTACIÓN QA PRUEBAS",
      numeroFactura: `TEST-${String(numeroDia).padStart(3, "0")}-${numero + 1}`,
      ...evento,
    }));
    const alertas = eventos.flatMap((evento) => evento.tiposAlerta);
    const placasCon = (tipo) => [...new Set(eventos.filter((evento) =>
      evento.tiposAlerta.includes(tipo)).map((evento) => evento.placa))];
    const repostadores = [...new Set(eventos.map((evento) => evento.placa))];
    return {
      fecha,
      numeroDia,
      diaSemana: diasSemana[new Date(`${fecha}T12:00:00Z`).getUTCDay()],
      repostadores,
      repostadoresFueraDeJornada: placasCon("FUERA_DE_JORNADA"),
      repostadoresMasDeUnRepostaje: placasCon("MAS_DE_UN_REPOSTAJE"),
      repostadoresPicoRecarga: placasCon("PICO_RECARGA"),
      validadores: {
        viernes: alertas.includes("REPOSTAJE_VIERNES") ? "SALVEDAD" : "OK",
        jornada: alertas.includes("FUERA_DE_JORNADA") ? "SALVEDAD" : "OK",
        masDeUnRepostaje: alertas.includes("MAS_DE_UN_REPOSTAJE") ? "SALVEDAD" : "OK",
        picoRecarga: alertas.includes("PICO_RECARGA") ? "SALVEDAD" : "OK",
      },
      tieneAlertas: alertas.length > 0,
      cantidadAlertas: alertas.length,
      eventos,
    };
  }),
};
