import type {
  AnticipoEjercicioFiscal,
  ContratistaRecord,
  ContratoObra,
  ObraPortfolioItem,
  ObraStatus,
  PolizaFianza,
  TipoPolizaFianza,
} from '../types/obra.types';
import type {
  BackendContratista,
  BackendContrato,
  BackendContratoAnticipo,
  BackendObra,
  BackendPoliza,
} from '../services/obras.service';
import type { BackendTipoPoliza } from '../services/admin.service';
import { formatMontoLabel, formatShortDate } from '../utils/formatters';
import { VALID_OBRA_STATUSES } from './obra.constants';

/**
 * Normaliza la clave de estatus entregada por el backend a uno de los estados válidos de UI.
 */
export function normalizeObraStatus(raw?: string | null): ObraStatus {
  const upper = (raw ?? '').trim().toUpperCase();
  if ((VALID_OBRA_STATUSES as readonly string[]).includes(upper)) {
    return upper as ObraStatus;
  }
  return 'EN_CONFIGURACION';
}

/** Convierte un registro de empresa contratista del backend al modelo de tabla/formularios. */
export function mapBackendContratista(c: BackendContratista): ContratistaRecord {
  return {
    id: String(c.id_contratista),
    rfc: c.rfc,
    razon_social: c.razon_social,
    registro_iva: c.registro_iva ?? undefined,
    registro_cmic: c.registro_cmic ?? undefined,
    registro_padron: c.registro_padron ?? undefined,
    activo: c.activo,
  };
}

/**
 * Combina la entidad Obra del backend con su contrato principal y razón social del contratista
 * para construir la tarjeta de portafolio usada en todo el frontend.
 */
export function mapBackendObra(
  obra: BackendObra,
  contrato?: ContratoObra | null,
  contratistasList: ContratistaRecord[] = []
): ObraPortfolioItem {
  const presupuesto = Number(obra.presupuesto_total ?? 0);
  const contratista = contrato
    ? contratistasList.find((c) => c.id === contrato.id_contratista)
    : undefined;

  return {
    id: String(obra.id_obra),
    idObra: obra.id_obra,
    contrato: contrato?.numero_contrato ?? 'Sin contrato asignado',
    nombre: obra.nombre_obra,
    ubicacion: obra.lugar_obra?.trim() || 'Por definir',
    contratista: contratista?.razon_social ?? 'Sin contratista asignado',
    estado: normalizeObraStatus(obra.clave_estatus),
    avanceFisico: 0,
    avanceProgramado: 0,
    avanceFinanciero: 0,
    fechaInicio: obra.fecha_inicio,
    fechaFinIso: obra.fecha_fin,
    fechaTermino: formatShortDate(obra.fecha_fin),
    presupuestoTotal: contrato?.monto_contrato ?? presupuesto,
    montoLabel: formatMontoLabel(contrato?.monto_contrato ?? presupuesto),
    asignados: ['RESIDENTE', 'SUPERVISOR', 'SUPERINTENDENTE'],
  };
}

/**
 * Traduce los anticipos por ejercicio fiscal del backend.
 * El backend almacena `porcentaje_amortizacion_default` como fracción decimal (0.10 -> 10%).
 */
export function mapBackendAnticipos(
  rows: BackendContratoAnticipo[]
): AnticipoEjercicioFiscal[] {
  return rows.map((row) => {
    const rawPct = Number(row.porcentaje_amortizacion_default ?? 0.1);
    const pctDisplay = rawPct <= 1 ? Number((rawPct * 100).toFixed(2)) : rawPct;
    return {
      id: String(row.id_anticipo),
      anio: row.ejercicio_fiscal,
      monto: Number(row.monto_anticipo ?? 0),
      porcentaje_amortizacion: pctDisplay,
    };
  });
}

/** Mapea un contrato del backend junto con su desglose de anticipos por ejercicio fiscal. */
export function mapBackendContrato(
  c: BackendContrato,
  anticipos: BackendContratoAnticipo[] = []
): ContratoObra {
  const mappedAnticipos = mapBackendAnticipos(anticipos);
  const montoAnticipo =
    Number(c.monto_anticipo ?? 0) ||
    mappedAnticipos.reduce((sum, a) => sum + a.monto, 0);

  return {
    id: String(c.id_contrato),
    obraId: String(c.id_obra),
    numero_contrato: c.numero_contrato,
    monto_contrato: Number(c.monto_contrato ?? 0),
    monto_anticipo: montoAnticipo,
    id_contratista: String(c.id_contratista),
    fecha_contrato: c.fecha_contrato ?? undefined,
    fecha_firma: c.fecha_contrato ?? undefined,
    adendum: c.numero_adendum ?? undefined,
    anticipos_por_ejercicio: mappedAnticipos,
  };
}

/** Resuelve el tipo semántico de fianza a partir del catálogo maestro de tipos de póliza. */
export function resolveTipoPolizaFromId(
  idTipoPoliza: number,
  tiposPoliza: BackendTipoPoliza[]
): TipoPolizaFianza {
  const match = tiposPoliza.find((t) => t.id_tipo_poliza === idTipoPoliza);
  const clave = (match?.clave ?? '').toUpperCase();
  if (clave.includes('CUMPLIMIENTO')) return 'CUMPLIMIENTO';
  if (clave.includes('VICIOS')) return 'VICIOS_OCULTOS';
  return 'ANTICIPO';
}

/**
 * Calcula la vigencia visual de una póliza comparando su fecha de vencimiento contra hoy:
 * vencida (< hoy), por vencer (≤ 30 días) o vigente (> 30 días).
 */
export function resolvePolizaStatus(fechaVencimiento: string): PolizaFianza['estatus'] {
  const todayIso = new Date().toISOString().slice(0, 10);
  if (fechaVencimiento < todayIso) return 'VENCIDA';
  const diffMs = new Date(fechaVencimiento).getTime() - new Date(todayIso).getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  if (diffDays <= 30) return 'POR_VENCER';
  return 'VIGENTE';
}

/** Adapta una póliza del backend al modelo de UI usado en Documentos y Cierre. */
export function mapBackendPoliza(
  p: BackendPoliza,
  obraId: string,
  tiposPoliza: BackendTipoPoliza[],
  montoFallback = 0
): PolizaFianza {
  return {
    id: String(p.id_poliza),
    obraId,
    contratoId: String(p.id_contrato),
    tipo: resolveTipoPolizaFromId(p.id_tipo_poliza, tiposPoliza),
    numero_poliza: p.numero_poliza,
    afianzadora: 'Afianzadora registrada',
    monto_asegurado: montoFallback,
    fecha_emision: p.fecha_emision ?? p.fecha_vencimiento,
    fecha_vencimiento: p.fecha_vencimiento,
    estatus: resolvePolizaStatus(p.fecha_vencimiento),
    archivoNombre: p.archivo_poliza || undefined,
  };
}
