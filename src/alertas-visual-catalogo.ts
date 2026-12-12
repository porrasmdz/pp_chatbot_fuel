export type TipoAlertaPDF =
  | "REPOSTAJE_VIERNES" | "FUERA_DE_JORNADA" | "MULTIPLES_REPOSTAJES" | "PICO_RECARGA"
  | "KILOMETRAJE_EN_LIMITE" | "KILOMETRAJE_EXCEDIDO" | "PRESUPUESTO_EXCEDIDO"
  | "FOTO_OBSERVADA" | "REINTENTOS_MAX";

export type IconoAlerta = "calendario" | "reloj" | "repeticion" | "tendencia"
  | "velocimetro" | "presupuesto" | "foto";
export type ColorAlerta = [number, number, number];

export type MetaAlerta = {
  titulo: string;
  color: ColorAlerta;
  icono: IconoAlerta;
};

/** Catálogo único para el adaptador y el componente PDF. */
export const CATALOGO_ALERTAS: Readonly<Record<TipoAlertaPDF, MetaAlerta>> = {
  REPOSTAJE_VIERNES: { titulo: "Repostaje en viernes", color: [177, 56, 61],
    icono: "calendario" },
  FUERA_DE_JORNADA: { titulo: "Fuera de jornada", color: [208, 119, 44],
    icono: "reloj" },
  MULTIPLES_REPOSTAJES: { titulo: "Múltiples repostajes", color: [45, 102, 158],
    icono: "repeticion" },
  PICO_RECARGA: { titulo: "Pico de recarga", color: [178, 132, 35],
    icono: "tendencia" },
  KILOMETRAJE_EN_LIMITE: { titulo: "Kilometraje en el límite", color: [178, 132, 35],
    icono: "velocimetro" },
  KILOMETRAJE_EXCEDIDO: { titulo: "Kilometraje excedido", color: [177, 56, 61],
    icono: "velocimetro" },
  PRESUPUESTO_EXCEDIDO: { titulo: "Presupuesto excedido", color: [177, 56, 61],
    icono: "presupuesto" },
  FOTO_OBSERVADA: { titulo: "Foto con observaciones", color: [208, 119, 44],
    icono: "foto" },
  REINTENTOS_MAX: { titulo: "Aclaraciones sin validar", color: [177, 56, 61],
    icono: "repeticion" },
};
