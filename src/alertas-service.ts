import { GoogleAuth } from "google-auth-library";
import { google } from "googleapis";
import { consolidarAlertas, type AlertasData, type ResultadoAlertas, type SheetRows } from "./alertas-rules.js";

export type AlertasConfig = { spreadsheetId: string; credentialsPath: string };

const RANGES = [
  "PARAMETROS!A:B",
  "Matriz!A:S",
  "Personas!A:C",
  "Calendario!A:J",
  "Indicadores!A:M",
  "PROMEDIOS_REPOSTAJE!A:H",
  "'FOTOS_SIN_NITIDEZ'!A:E",
] as const;

const MAX_RETRY_RANGE = "'REINTENTOS_MAX'!A:F";

export class AlertasService {
  constructor(private readonly config: AlertasConfig) {
    if (!config.spreadsheetId || !config.credentialsPath) {
      throw new Error("Configura GOOGLE_SPREADSHEET_ID y GOOGLE_APPLICATION_CREDENTIALS");
    }
  }

  static fromEnv(): AlertasService {
    return new AlertasService({
      spreadsheetId: process.env.GOOGLE_SPREADSHEET_ID ?? "",
      credentialsPath: process.env.GOOGLE_APPLICATION_CREDENTIALS ?? "",
    });
  }

  async obtenerAlertas(options: { fechaInicio?: string; fechaFin?: string } = {}): Promise<ResultadoAlertas> {
    const auth = new GoogleAuth({
      keyFile: this.config.credentialsPath,
      scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
    });
    const sheets = google.sheets({ version: "v4", auth });
    const response = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: this.config.spreadsheetId,
      ranges: [...RANGES],
      valueRenderOption: "UNFORMATTED_VALUE",
      dateTimeRenderOption: "SERIAL_NUMBER",
    });
    const blocks = response.data.valueRanges;
    if (!blocks || blocks.length !== RANGES.length) throw new Error("Google Sheets devolvió una respuesta incompleta");
    const rows = (index: number): SheetRows => (blocks[index].values ?? []) as SheetRows;
    const metadata = await sheets.spreadsheets.get({
      spreadsheetId: this.config.spreadsheetId,
      fields: "sheets.properties.title",
    });
    const hasMaxRetrySheet = metadata.data.sheets?.some(sheet => sheet.properties?.title === "REINTENTOS_MAX") ?? false;
    const maxRetryRows = hasMaxRetrySheet
      ? (await sheets.spreadsheets.values.get({
        spreadsheetId: this.config.spreadsheetId,
        range: MAX_RETRY_RANGE,
        valueRenderOption: "UNFORMATTED_VALUE",
        dateTimeRenderOption: "SERIAL_NUMBER",
      })).data.values as SheetRows | undefined
      : undefined;
    const data: AlertasData = {
      parametros: rows(0), matriz: rows(1), personas: rows(2),
      calendario: rows(3), indicadores: rows(4), promedios: rows(5),
      fotosSinNitidez: rows(6),
      reintentosMax: maxRetryRows ?? [],
    };
    return consolidarAlertas(data, options);
  }
}
