import type React from 'react';

/**
 * Formatea un monto numérico o decimal serializado como moneda mexicana (MXN).
 * Permite ajustar decimales para vistas de resumen (0) o detalle financiero (2).
 */
export function formatMXN(
  amount: number | string | null | undefined,
  maximumFractionDigits = 2
): string {
  const parsed = Number(amount ?? 0);
  const safe = Number.isFinite(parsed) ? parsed : 0;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits,
  }).format(safe);
}

/**
 * Convierte una fecha ISO (YYYY-MM-DD) a formato legible corto en español (ej. "20 dic 2024").
 */
export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const months = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const parsedMonth = Number(parts[1]);
  if (Number.isNaN(parsedMonth)) return iso;
  const monthIdx = Math.max(0, Math.min(11, parsedMonth - 1));
  return `${parts[2]} ${months[monthIdx]} ${parts[0]}`;
}

/**
 * Formatea una marca de tiempo ISO a fecha y hora local en español (es-MX).
 * Si la cadena no es una fecha válida, devuelve el texto original o '—'.
 */
export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Resume montos millonarios con sufijo "M" (ej. "$25.0 M") para tarjetas de portafolio.
 */
export function formatMontoLabel(monto: number): string {
  if (monto >= 1_000_000) {
    return `$${(monto / 1_000_000).toFixed(1)} M`;
  }
  return formatMXN(monto, 0);
}

/**
 * Impide capturar signos negativos, positivos o notación científica en inputs numéricos.
 */
export function blockNegativeKey(e: React.KeyboardEvent<HTMLInputElement>): void {
  if (e.key === '-' || e.key === '+' || e.key === 'e' || e.key === 'E') {
    e.preventDefault();
  }
}

/**
 * Dispara la descarga de un Blob binario en el navegador liberando inmediatamente su ObjectURL.
 */
export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Extrae el nombre base de un archivo a partir de una ruta o URL almacenada en el backend.
 * Si la ruta está vacía o no contiene segmento final, devuelve el nombre alterno indicado.
 */
export function getFileDisplayName(
  pathOrName?: string | null,
  fallback = 'archivo'
): string {
  if (!pathOrName) return fallback;
  const normalized = pathOrName.replace(/\\/g, '/');
  return normalized.split('/').pop() || fallback;
}

/**
 * Formatea la fecha de carga de un documento a formato corto legible en español (es-MX).
 */
export function formatDocDate(iso?: string | null): string {
  if (!iso) return 'Sin fecha';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}
