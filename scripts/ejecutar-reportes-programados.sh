#!/usr/bin/env bash
set -uo pipefail

# Cron puede invocarlo cada hora: solo actúa a las 23:55 de Guayaquil.
# --run-now ejecuta las tareas pendientes de inmediato; --dry-run solo las muestra.
modo="${1:-}"
if [[ -n "$modo" && "$modo" != "--run-now" && "$modo" != "--dry-run" ]]; then
  printf 'Uso: %s [--run-now|--dry-run]\n' "$0" >&2
  exit 2
fi

raiz="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
salida="$raiz/output"
hoy="$(TZ=America/Guayaquil date +%F)"
hora="$(TZ=America/Guayaquil date +%H)"
if [[ -z "$modo" && "$hora" != "23" ]]; then
  exit 0
fi

umask 077
mkdir -p -- "$salida/logs"
if ! command -v flock >/dev/null 2>&1; then
  echo '[ERROR] Falta flock; instala el paquete util-linux.' >&2
  exit 1
fi
exec 9>"$salida/.reportes-programados.lock"
if ! flock -n 9; then
  printf '[WARN] Ya hay una ejecución de reportes en curso.\n' >&2
  exit 0
fi
exec > >(tee -a "$salida/logs/reportes-$hoy.log") 2>&1

runner="${REPORT_RUNNER:-node}"
if [[ "$runner" == "node" ]]; then
  node_bin="${NODE_BIN:-node}"
  if ! command -v "$node_bin" >/dev/null 2>&1 || [[ ! -f "$raiz/dist/alertas-service.js" ]]; then
    echo '[ERROR] Instala Node.js y ejecuta npm ci && npm run build en el proyecto.'
    exit 1
  fi
elif [[ "$runner" == "docker" ]]; then
  if ! command -v docker >/dev/null 2>&1; then
    echo '[ERROR] Docker Compose no está disponible.'
    exit 1
  fi
else
  echo '[ERROR] REPORT_RUNNER debe ser node o docker.'
  exit 2
fi

fecha_programada() {
  local tipo="$1" primer_dia="${hoy:0:7}-01" ultimo_dia ultimo_anterior
  ultimo_dia="$(date -u -d "$primer_dia +1 month -1 day" +%F)"
  ultimo_anterior="$(date -u -d "$primer_dia -1 day" +%F)"
  case "$tipo" in
    diario) printf '%s\n' "$hoy" ;;
    semanal)
      if [[ "$hoy" == "$ultimo_dia" ]]; then printf '%s\n' "$hoy"
      elif (( 10#${hoy:8:2} >= 15 )); then printf '%s-15\n' "${hoy:0:7}"
      else printf '%s\n' "$ultimo_anterior"; fi ;;
    mensual)
      if [[ "$hoy" == "$ultimo_dia" ]]; then printf '%s\n' "$hoy"
      else printf '%s\n' "$ultimo_anterior"; fi ;;
  esac
}

ejecutar() {
  local tipo="$1" script="$2"
  local archivo="$salida/.ultimo-reporte-$1" pendiente="$salida/.pendiente-reporte-$1"
  local anterior="" referencia
  referencia="$(fecha_programada "$tipo")"
  local -a argumentos
  if [[ -f "$pendiente" ]]; then
    IFS= read -r referencia < "$pendiente"
    if [[ ! "$referencia" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || ! date -u -d "$referencia" >/dev/null 2>&1 || [[ "$referencia" > "$hoy" ]]; then
      echo "[ERROR] Fecha inválida en $pendiente"
      return 1
    fi
  elif [[ -f "$archivo" ]]; then
    IFS= read -r anterior < "$archivo"
    if [[ ! "$anterior" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || ! date -u -d "$anterior" >/dev/null 2>&1; then
      echo "[ERROR] Fecha inválida en $archivo"
      return 1
    fi
    if [[ "$anterior" > "$hoy" ]]; then
      echo "[ERROR] $archivo contiene una fecha futura."
      return 1
    fi
    if [[ "$referencia" == "$anterior" || "$referencia" < "$anterior" ]]; then
      echo "[INFO] Reporte $tipo: ya se procesó la última fecha programada ($anterior)."
      return 0
    fi
  fi

  if [[ "$modo" == "--dry-run" ]]; then
    echo "[INFO] Reporte $tipo: corresponde ejecutar para $referencia."
    return 0
  fi
  if [[ ! -f "$pendiente" ]]; then
    printf '%s\n' "$referencia" > "$pendiente.tmp"
    mv -f -- "$pendiente.tmp" "$pendiente"
  fi
  if [[ "$tipo" == "mensual" ]]; then
    argumentos=("--mes=${referencia:5:2}" "--anio=${referencia:0:4}")
  else
    argumentos=("--fecha=$referencia")
  fi
  echo "[INFO] Ejecutando reporte $tipo ($referencia)."
  if [[ "$runner" == "docker" ]]; then
    (cd "$raiz" && docker compose run --rm --no-deps \
      -v "$salida:/app/output" chatbot node "/app/scripts/$script" "${argumentos[@]}") || return 1
  else
    (cd "$raiz" && "$node_bin" "scripts/$script" "${argumentos[@]}") || return 1
  fi
  printf '%s\n' "$referencia" > "$archivo.tmp"
  mv -f -- "$archivo.tmp" "$archivo"
  rm -f -- "$pendiente"
  echo "[OK] Reporte $tipo procesado para $referencia."
}

estado=0
ejecutar diario generar-reporte-del-dia.js || estado=1
ejecutar semanal generar-reporte-semanal.js || estado=1
ejecutar mensual generar-reporte-mensual.js || estado=1
exit "$estado"
