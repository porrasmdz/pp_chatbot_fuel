import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

// Baileys 6.7.24 treats the string offline="0" as true. That sends new
// messages through the serial backlog and marks them as historical.
const require = createRequire(import.meta.url);
const packagePath = require.resolve("@whiskeysockets/baileys/package.json");
const baileys = JSON.parse(readFileSync(packagePath, "utf8"));
if (baileys.version !== "6.7.24") {
  throw new Error(`Revisar parche de mensajes offline para Baileys ${baileys.version}`);
}

const filePath = join(packagePath, "..", "lib", "Socket", "messages-recv.js");
let source = readFileSync(filePath, "utf8");
const changes = [
  ["node.attrs.offline ? 'append' : 'notify'", "node.attrs.offline === '1' ? 'append' : 'notify'", 1],
  ["const isOffline = !!node.attrs.offline;", "const isOffline = node.attrs.offline === '1';", 1],
  ["offline: !!attrs.offline,", "offline: attrs.offline === '1',", 2],
];

for (const [before, after, expected] of changes) {
  const matches = source.split(before).length - 1;
  const patched = source.split(after).length - 1;
  if (matches === expected) source = source.replaceAll(before, after);
  else if (matches !== 0 || patched !== expected) {
    throw new Error(`No coincide el código esperado de Baileys: ${before}`);
  }
}

writeFileSync(filePath, source);
console.log("Parche Baileys: offline=0 se procesa como mensaje nuevo.");

// libsignal imprime la sesión completa, incluidas claves privadas, al cerrar
// una sesión. Conservamos el aviso sin volcar el material criptográfico.
const libsignalPath = require.resolve("libsignal/package.json");
const libsignal = JSON.parse(readFileSync(libsignalPath, "utf8"));
if (libsignal.version !== "6.0.0") {
  throw new Error(`Revisar parche de logs para libsignal ${libsignal.version}`);
}
const sessionRecordPath = join(libsignalPath, "..", "src", "session_record.js");
let sessionRecord = readFileSync(sessionRecordPath, "utf8");
for (const [before, after] of [
  ['console.warn("Session already closed", session);', 'console.warn("Session already closed");'],
  ['console.info("Closing session:", session);', 'console.info("Closing session");'],
]) {
  const matches = sessionRecord.split(before).length - 1;
  const patched = sessionRecord.split(after).length - 1;
  if (matches === 1) sessionRecord = sessionRecord.replace(before, after);
  else if (matches !== 0 || patched !== 1) throw new Error(`No coincide el código esperado de libsignal: ${before}`);
}
writeFileSync(sessionRecordPath, sessionRecord);
