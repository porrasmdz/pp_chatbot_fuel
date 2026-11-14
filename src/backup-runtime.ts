import type { SheetConfig } from "./sheets.js";
import { DriveBackupQueue, type BackupQueueEvent, type StagedBackup } from "./drive-backup-queue.js";
import { DriveBackupService, type BackupPhoto, type BackupResult } from "./drive-backup-service.js";
import { registrarPersonaSiFalta, registeredSignatures } from "./personas.js";

export class BackupRuntime {
  readonly queue: DriveBackupQueue;
  private running = false;
  private service: DriveBackupService | null = null;

  constructor(private readonly sheetConfig: SheetConfig, dataDir: string) {
    this.queue = new DriveBackupQueue(dataDir);
  }

  async start(): Promise<void> {
    await this.queue.init();
    console.log(`[INFO] Cola Drive iniciada: 1 intento inicial y hasta ${this.queue.maxRetries} reintento(s) automáticos.`);
    void this.processPending();
    const timer = setInterval(() => { void this.processPending(); }, 60_000);
    timer.unref();
  }

  async stage(input: {
    idRegistro: string; phone: string | null; jid: string; claimedPlate: string;
    fecha: string; hora: string; signature: string; factura: BackupPhoto; kilometraje: BackupPhoto;
  }): Promise<"COMPLETE" | "EXISTING" | "STAGED"> {
    const estado = await this.queue.stage(input);
    if (estado === "STAGED") console.log(`[INFO] Drive ${input.idRegistro}: 2 fotos guardadas localmente; esperando confirmación de Matriz.`);
    else if (estado === "EXISTING") console.log(`[INFO] Drive ${input.idRegistro}: ya existe un respaldo pendiente en la cola.`);
    else console.log(`[OK] Drive ${input.idRegistro}: respaldo completo confirmado previamente.`);
    return estado;
  }

  async alreadyRegistered(id: string): Promise<boolean> {
    const job = await this.queue.get(id);
    if (job?.status === "READY" || await this.queue.isComplete(id)) return true;
    if (!job) return false;
    const signatures = await registeredSignatures(this.sheetConfig);
    await this.queue.recoverRegistered(signatures);
    return (await this.queue.get(id))?.status === "READY";
  }

  async markRegistered(id: string, range: string): Promise<void> {
    await this.queue.markReady(id, range);
    console.log(`[INFO] Drive ${id}: registro confirmado en Matriz; iniciando respaldo de 2 fotos.`);
    void this.processPending();
  }

  private async worker(input: StagedBackup): Promise<BackupResult> {
    console.log(`[INFO] Drive ${input.job.idRegistro}: consultando nombre y placa en Personas.`);
    const registro = await registrarPersonaSiFalta(this.sheetConfig, {
      phone: input.job.phone, jid: input.job.jid, placa: input.job.claimedPlate,
    });
    const person = registro.persona;
    if (registro.estado === "CREADA") {
      console.log(`[OK] Personas: placa ${person.placa} registrada como USUARIO_DESCONOCIDO desde un respaldo ya confirmado en Matriz.`);
    }
    this.service ??= await DriveBackupService.fromEnv();
    return this.service.respaldarRepostaje({
      idRegistro: input.job.idRegistro, placa: person.placa, empleado: person.empleado,
      fecha: input.job.fecha, hora: input.job.hora,
      factura: input.factura, kilometraje: input.kilometraje,
    }, event => {
      const prefijo = `Drive ${input.job.idRegistro}`;
      if (event.etapa === "carpeta") {
        console.log(`[INFO] ${prefijo}: carpeta ${event.estado === "iniciando" ? "en verificación" : "verificada"}.`);
      } else if (event.estado === "iniciando") {
        console.log(`[INFO] ${prefijo}: ${event.rol} en curso (${event.completadas}/2 fotos confirmadas).`);
      } else if (event.estado === "fallida") {
        console.error(`[ERROR] ${prefijo}: ${event.rol} falló (${event.completadas}/2 fotos confirmadas): ${event.error ?? "error desconocido"}`);
      } else {
        console.log(`[OK] ${prefijo}: ${event.rol} ${event.estado === "existente" ? "ya existía y fue verificada" : "subida y verificada"} (${event.completadas}/2 fotos confirmadas).`);
      }
    });
  }

  private logQueueEvent(event: BackupQueueEvent): void {
    const prefijo = `Drive ${event.idRegistro}`;
    if (event.type === "start") {
      console.log(`[INFO] ${prefijo}: intento ${event.intento}/${this.queue.maxRetries + 1}.`);
    } else if (event.type === "complete") {
      console.log(`[OK] ${prefijo}: respaldo completo; factura y kilometraje confirmados en Drive.`);
    } else {
      const avance = event.factura === null || event.kilometraje === null
        ? "avance de fotos no verificado"
        : `${Number(event.factura) + Number(event.kilometraje)}/2 fotos confirmadas`;
      if (event.type === "retry") {
        const siguiente = new Date(event.nextAttemptAt!).toLocaleString("es-EC", {
          timeZone: "America/Guayaquil", hour12: false });
        console.warn(`[WARN] ${prefijo}: respaldo pendiente (${avance}). ${event.error}. Siguiente intento: ${siguiente}; reintentos restantes: ${this.queue.maxRetries + 1 - event.intento}.`);
      } else {
        console.error(`[ERROR] ${prefijo}: respaldo fallido tras ${event.intento} intento(s) (${avance}). ${event.error}. ${event.reintentosAgotados ? "Se agotaron los reintentos automáticos." : "Error no reintentable."}`);
      }
    }
  }

  async processPending(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      if (await this.queue.hasStaged()) {
        try {
          const signatures = await registeredSignatures(this.sheetConfig);
          await this.queue.recoverRegistered(signatures);
        } catch (error) {
          console.error("No se pudieron reconciliar los trabajos de Drive con Matriz:", error instanceof Error ? error.message : "error desconocido");
        }
      }
      let completos = 0;
      let pendientes = 0;
      let fallidos = 0;
      const processed = await this.queue.runDue(input => this.worker(input), Date.now(), event => {
        this.logQueueEvent(event);
        if (event.type === "complete") completos++;
        else if (event.type === "retry") pendientes++;
        else if (event.type === "blocked") fallidos++;
      });
      if (processed) console.log(`[INFO] Cola Drive: ${processed} intento(s); ${completos} respaldo(s) completo(s), ${pendientes} pendiente(s), ${fallidos} fallido(s).`);
    } catch (error) {
      console.error("No se pudo procesar la cola de respaldos Drive:", error instanceof Error ? error.message : "error desconocido");
    } finally { this.running = false; }
  }
}
