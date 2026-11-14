import assert from "node:assert/strict";
import { test } from "node:test";
import { identifyPersonByPlate, registrarPersonaSiFalta } from "../src/personas.ts";

const config = { spreadsheetId: "test", credentialsPath: "unused", sheetName: "Matriz" };
const input = { phone: null, jid: "12345@lid", placa: "test-001" };

function fakeSheets(initial: Array<Array<string | number>>) {
  const rows = initial.map(row => [...row]);
  const appended: Array<Array<string | number>> = [];
  const client = { spreadsheets: { values: {
    get: async () => ({ data: { values: rows.map(row => [...row]) } }),
    append: async ({ requestBody }: { requestBody: { values: Array<Array<string | number>> } }) => {
      const row = [...requestBody.values[0]];
      rows.push(row);
      appended.push(row);
      return { data: { updates: { updatedRows: 1 } } };
    },
  } } };
  return { client: client as any, appended };
}

test("crea una placa desconocida con LID y nombre provisional una sola vez", async () => {
  const sheets = fakeSheets([["TELF", "NOMBRE", "PLACA"]]);
  const [first, second] = await Promise.all([
    registrarPersonaSiFalta(config, input, sheets.client),
    registrarPersonaSiFalta(config, input, sheets.client),
  ]);
  assert.equal(first.estado, "CREADA");
  assert.equal(second.estado, "CREADA");
  assert.deepEqual(sheets.appended, [["12345@lid", "USUARIO_DESCONOCIDO", "TEST-001"]]);
  assert.equal((await registrarPersonaSiFalta(config, input, sheets.client)).estado, "EXISTENTE");
});

test("Drive usa nombre y placa existentes aunque el TELF sea diferente", async () => {
  const sheets = fakeSheets([["TELF", "NOMBRE", "PLACA"], ["0999999999", "ANA VEGA", "TEST-001"]]);
  assert.deepEqual(identifyPersonByPlate([["TELF", "NOMBRE", "PLACA"], ["0999999999", "ANA VEGA", "TEST-001"]], "test 001"),
    { placa: "TEST-001", empleado: "ANA VEGA" });
  const result = await registrarPersonaSiFalta(config, input, sheets.client);
  assert.deepEqual(result, { estado: "EXISTENTE", persona: { placa: "TEST-001", empleado: "ANA VEGA" } });
  assert.equal(sheets.appended.length, 0);
});

test("rechaza placas con nombres contradictorios o vacíos", async () => {
  const sheets = fakeSheets([["TELF", "NOMBRE", "PLACA"], ["1", "ANA", "TEST-001"], ["2", "LUIS", "TEST-001"]]);
  await assert.rejects(registrarPersonaSiFalta(config, input, sheets.client), /contradictorios/);
  assert.equal(sheets.appended.length, 0);
  assert.throws(() => identifyPersonByPlate([["TELF", "NOMBRE", "PLACA"], ["1", "", "TEST-001"]], "TEST-001"), /vacíos/);
});
