import { GoogleAuth } from "google-auth-library";
import { google, type sheets_v4 } from "googleapis";
import type { SheetConfig } from "./sheets.js";
import { registrationSignature } from "./drive-backup-queue.js";

export type PersonaVehiculo = { placa: string; empleado: string };
export type RegistroPersona = { estado: "EXISTENTE" | "CREADA"; persona: PersonaVehiculo };
const NOMBRE_DESCONOCIDO = "USUARIO_DESCONOCIDO";
const altasEnCurso = new Map<string, Promise<RegistroPersona>>();

function plateKey(value: string): string { return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
function phoneKey(value: string): string {
  const raw = value.trim().toLowerCase();
  if (raw.endsWith("@lid")) return raw;
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length === 10) digits = `593${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith("9")) digits = `593${digits}`;
  return digits;
}

export function identifyPerson(rows: Array<Array<string | number>>, phone: string | null, jid: string, claimedPlate: string): PersonaVehiculo | null {
  const sender = phoneKey(phone || jid);
  const plate = plateKey(claimedPlate);
  if (!sender || !plate) return null;
  const header = rows.findIndex(row => String(row[0] ?? "").trim().toUpperCase() === "TELF" && String(row[2] ?? "").trim().toUpperCase() === "PLACA");
  if (header < 0) throw new Error("Personas no contiene las columnas TELF, NOMBRE y PLACA en A:C");
  const matches = rows.slice(header + 1).filter(row => phoneKey(String(row[0] ?? "")) === sender && plateKey(String(row[2] ?? "")) === plate);
  const identities = [...new Map(matches.map(row => {
    const placa = String(row[2] ?? "").trim().toUpperCase();
    const empleado = String(row[1] ?? "").trim();
    return [`${placa}|${empleado}`, { placa, empleado }];
  })).values()].filter(item => item.empleado);
  if (identities.length > 1) throw new Error("Personas contiene identidades contradictorias para este teléfono y placa");
  return identities[0] ?? null;
}

/** Identidad para Drive: la placa determina la carpeta y el nombre viene de Personas. */
export function identifyPersonByPlate(rows: Array<Array<string | number>>, claimedPlate: string): PersonaVehiculo | null {
  const plate = plateKey(claimedPlate);
  if (!plate) return null;
  const header = rows.findIndex(row => String(row[0] ?? "").trim().toUpperCase() === "TELF"
    && String(row[1] ?? "").trim().toUpperCase() === "NOMBRE"
    && String(row[2] ?? "").trim().toUpperCase() === "PLACA");
  if (header < 0) throw new Error("Personas no contiene las columnas TELF, NOMBRE y PLACA en A:C");
  const matches = rows.slice(header + 1).filter(row => plateKey(String(row[2] ?? "")) === plate);
  if (!matches.length) return null;
  const identities = [...new Map(matches.map(row => {
    const placa = String(row[2] ?? "").trim().toUpperCase();
    const empleado = String(row[1] ?? "").trim();
    return [`${plate}|${empleado.toUpperCase()}`, { placa, empleado }];
  })).values()];
  if (identities.length !== 1 || !identities[0].empleado) {
    throw new Error(`Personas tiene nombres contradictorios o vacíos para la placa ${claimedPlate}`);
  }
  return identities[0];
}

/** Registra una placa nueva tras validar ambas fotos y confirmar el repostaje en Matriz. */
export async function registrarPersonaSiFalta(config: SheetConfig,
  input: { phone: string | null; jid: string; placa: string },
  cliente?: sheets_v4.Sheets): Promise<RegistroPersona> {
  const placaClave = plateKey(input.placa);
  const identificador = (input.phone || input.jid).trim();
  if (!placaClave) throw new Error("Falta placa válida para consultar Personas");
  const previa = altasEnCurso.get(placaClave);
  if (previa) return previa;
  const alta = (async () => {
    const sheets = cliente ?? google.sheets({ version: "v4", auth: new GoogleAuth({
      keyFile: config.credentialsPath, scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    }) });
    const leer = async () => {
      const response = await sheets.spreadsheets.values.get({ spreadsheetId: config.spreadsheetId,
        range: "Personas!A:C", valueRenderOption: "UNFORMATTED_VALUE" });
      return (response.data.values ?? []) as Array<Array<string | number>>;
    };
    const filas = await leer();
    const existente = identifyPersonByPlate(filas, input.placa);
    if (existente) return { estado: "EXISTENTE" as const, persona: existente };
    if (!phoneKey(identificador)) throw new Error("Falta TELF válido para registrar la placa nueva en Personas");
    const placa = input.placa.trim().toUpperCase();
    const response = await sheets.spreadsheets.values.append({ spreadsheetId: config.spreadsheetId,
      range: "Personas!A:C", valueInputOption: "RAW", insertDataOption: "INSERT_ROWS",
      requestBody: { values: [[identificador, NOMBRE_DESCONOCIDO, placa]] } });
    if (response.data.updates?.updatedRows !== 1) throw new Error("Google Sheets no confirmó el alta en Personas");
    const confirmada = identifyPersonByPlate(await leer(), placa);
    if (!confirmada) throw new Error("No se pudo verificar el alta de la placa en Personas");
    return { estado: "CREADA" as const, persona: confirmada };
  })();
  altasEnCurso.set(placaClave, alta);
  try { return await alta; }
  finally { if (altasEnCurso.get(placaClave) === alta) altasEnCurso.delete(placaClave); }
}

export async function lookupPerson(config: SheetConfig, phone: string | null, jid: string, claimedPlate: string): Promise<PersonaVehiculo | null> {
  const auth = new GoogleAuth({ keyFile: config.credentialsPath, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
  const sheets = google.sheets({ version: "v4", auth });
  const response = await sheets.spreadsheets.values.get({ spreadsheetId: config.spreadsheetId, range: "Personas!A:C", valueRenderOption: "UNFORMATTED_VALUE" });
  return identifyPerson((response.data.values ?? []) as Array<Array<string | number>>, phone, jid, claimedPlate);
}

export async function registeredSignatures(config: SheetConfig): Promise<Set<string>> {
  const auth = new GoogleAuth({ keyFile: config.credentialsPath, scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"] });
  const sheets = google.sheets({ version: "v4", auth });
  const safeSheetName = config.sheetName.replaceAll("'", "''");
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: config.spreadsheetId, range: `'${safeSheetName}'!A:Q`,
    valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER",
  });
  return new Set((response.data.values ?? []).slice(1).map(row => registrationSignature(row)));
}
