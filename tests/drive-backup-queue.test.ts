import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DriveBackupQueue, registrationSignature, stableRecordId,
  type BackupQueueEvent } from "../src/drive-backup-queue.ts";
import { identifyPerson } from "../src/personas.ts";
import type { BackupResult } from "../src/drive-backup-service.ts";

const photo = { buffer: Buffer.from("foto ficticia"), mimeType: "image/png" };
const stageInput = (idRegistro: string) => ({
  idRegistro, phone: "0991234567", jid: "593991234567@s.whatsapp.net", claimedPlate: "GSH1234",
  fecha: "2026-11-13", hora: "12:00:00",
  signature: registrationSignature(["593991234567", 12000, "", "2026-11-13", "12:00:00", "", "", "", 27.4, "GSH1234", "", "", "FACT-1"]),
  factura: photo, kilometraje: photo,
});
const result = (id: string, estado: "COMPLETO" | "PARCIAL" | "FALLIDO", reintentar = true): BackupResult => ({
  exito: estado === "COMPLETO", estado, idRegistro: id,
  carpeta: { id: "folder", nombre: "GSH1234_ANDRES PORRAS" },
  archivos: { factura: { id: "factura", nombre: "factura.jpg", url: "https://drive.google.com/factura" },
    kilometraje: estado === "COMPLETO" ? { id: "km", nombre: "km.jpg", url: "https://drive.google.com/km" } : null },
  reintentar,
});

test("genera un ID estable desde los dos mensajes y relaciona teléfono y placa con Personas", () => {
  const first = stableRecordId("chat", "tablero", "factura", "GSH1234", "2026-11-13", "12:00:00");
  assert.equal(first, stableRecordId("chat", "tablero", "factura", "GSH1234", "2026-11-13", "12:00:00"));
  assert.notEqual(first, stableRecordId("otro-chat", "tablero", "factura", "GSH1234", "2026-11-13", "12:00:00"));
  const rows = [["TELF", "NOMBRE", "PLACA"], ["593991234567", "ANDRES PORRAS", "GSH1234"], ["593991234567", "ANDRES PORRAS", "ABC5678"]];
  assert.deepEqual(identifyPerson(rows, "0991234567", "chat", "gsh-1234"), { placa: "GSH1234", empleado: "ANDRES PORRAS" });
  assert.equal(identifyPerson(rows, "0991234567", "chat", "DESCONOCIDA"), null);
  assert.equal(identifyPerson(rows, "0980000000", "chat", "GSH1234"), null);
});

test("recupera fotos tras reinicio y borra las imágenes solo al completar", async () => {
  const dir = await mkdtemp(join(tmpdir(), "global-crops-backup-"));
  const id = stableRecordId("chat", "tablero", "factura", "GSH1234", "2026-11-13", "12:00:00");
  try {
    const firstProcess = new DriveBackupQueue(dir);
    assert.equal(await firstProcess.stage(stageInput(id)), "STAGED");
    const secondProcess = new DriveBackupQueue(dir);
    await secondProcess.init();
    assert.equal(await secondProcess.recoverRegistered(new Set([stageInput(id).signature])), 1);
    assert.equal((await secondProcess.get(id))?.status, "READY");
    let calls = 0;
    assert.equal(await secondProcess.runDue(async input => { calls++; assert.equal(input.factura.buffer.toString(), "foto ficticia"); return result(id, "PARCIAL"); }, 1000), 1);
    assert.equal((await secondProcess.get(id))?.attempts, 1);
    assert.equal(await secondProcess.runDue(async () => { calls++; return result(id, "COMPLETO"); }, 2000), 0);
    assert.equal(await secondProcess.runDue(async () => { calls++; return result(id, "COMPLETO"); }, 7000), 1);
    assert.equal(calls, 2);
    assert.equal(await secondProcess.isComplete(id), true);
    assert.equal(await secondProcess.get(id), null);
    assert.equal(await secondProcess.stage(stageInput(id)), "COMPLETE");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("bloquea errores permanentes hasta reintento explícito", async () => {
  const dir = await mkdtemp(join(tmpdir(), "global-crops-backup-"));
  const id = "registro-bloqueado";
  try {
    const queue = new DriveBackupQueue(dir);
    await queue.stage(stageInput(id));
    await queue.markReady(id);
    assert.equal(await queue.runDue(async () => result(id, "FALLIDO", false), 1000), 1);
    assert.equal((await queue.get(id))?.status, "BLOCKED");
    assert.equal(await queue.runDue(async () => result(id, "COMPLETO"), 999999), 0);
    assert.equal(await queue.resetBlocked(), 1);
    assert.equal(await queue.runDue(async () => result(id, "COMPLETO"), 999999), 1);
    assert.equal(await queue.isComplete(id), true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("reintenta cinco veces con espera incremental y luego registra fallo", async () => {
  const dir = await mkdtemp(join(tmpdir(), "global-crops-retries-"));
  const id = "registro-sin-persona";
  try {
    const queue = new DriveBackupQueue(dir, 5);
    await queue.stage(stageInput(id));
    await queue.markReady(id);
    const events: BackupQueueEvent[] = [];
    const attemptsAt = [0, 5_000, 15_000, 35_000, 75_000, 155_000];
    for (const now of attemptsAt) {
      assert.equal(await queue.runDue(async () => ({ ...result(id, "FALLIDO"),
        error: "No coincide con Personas" }), now, event => events.push(event)), 1);
    }
    assert.deepEqual(events.filter(event => event.type === "retry").map(event => event.nextAttemptAt),
      attemptsAt.slice(1));
    assert.equal(events.at(-1)?.type, "blocked");
    assert.equal(events.at(-1)?.type === "blocked" && events.at(-1).reintentosAgotados, true);
    assert.equal((await queue.get(id))?.attempts, 6);
    assert.equal((await queue.get(id))?.status, "BLOCKED");
    assert.equal(await queue.runDue(async () => result(id, "COMPLETO"), 999_999), 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("valida el límite de reintentos configurable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "global-crops-retry-config-"));
  const anterior = process.env.GOOGLE_DRIVE_MAX_RETRIES;
  try {
    assert.throws(() => new DriveBackupQueue(dir, -1), /GOOGLE_DRIVE_MAX_RETRIES/);
    process.env.GOOGLE_DRIVE_MAX_RETRIES = "2";
    assert.equal(new DriveBackupQueue(dir).maxRetries, 2);
    process.env.GOOGLE_DRIVE_MAX_RETRIES = "inválido";
    assert.throws(() => new DriveBackupQueue(dir), /GOOGLE_DRIVE_MAX_RETRIES/);
    const queue = new DriveBackupQueue(dir, 0);
    await queue.stage(stageInput("sin-reintentos"));
    await queue.markReady("sin-reintentos");
    await queue.runDue(async () => result("sin-reintentos", "FALLIDO"), 0);
    assert.equal((await queue.get("sin-reintentos"))?.status, "BLOCKED");
  } finally {
    if (anterior === undefined) delete process.env.GOOGLE_DRIVE_MAX_RETRIES;
    else process.env.GOOGLE_DRIVE_MAX_RETRIES = anterior;
    await rm(dir, { recursive: true, force: true });
  }
});

test("bloquea un trabajo antiguo que ya excede el nuevo límite", async () => {
  const dir = await mkdtemp(join(tmpdir(), "global-crops-retry-old-"));
  try {
    const anterior = new DriveBackupQueue(dir, 5);
    await anterior.stage(stageInput("registro-antiguo"));
    await anterior.markReady("registro-antiguo");
    await anterior.runDue(async () => result("registro-antiguo", "FALLIDO"), 0);
    const actual = new DriveBackupQueue(dir, 0);
    let called = false;
    const events: BackupQueueEvent[] = [];
    assert.equal(await actual.runDue(async () => { called = true;
      return result("registro-antiguo", "COMPLETO"); }, 5000,
    event => events.push(event)), 1);
    assert.equal(called, false);
    assert.equal((await actual.get("registro-antiguo"))?.status, "BLOCKED");
    assert.equal(events[0].type, "blocked");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
