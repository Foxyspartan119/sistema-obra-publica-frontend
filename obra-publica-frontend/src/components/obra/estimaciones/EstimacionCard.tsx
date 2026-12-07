import type React from 'react';
import {
  Banknote,
  Download,
  Eye,
  FileSpreadsheet,
  FileUp,
  FolderOpen,
  Loader2,
  Pencil,
  Receipt,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { StatusBadge, type BadgeVariant } from '../../common/StatusBadge';
import type {
  BackendEstimacion,
  BackendFacturacionEstimacion,
} from '../../../services/estimaciones.service';
import { formatMXN } from '../../../utils/formatters';

interface EstimacionCardProps {
  est: BackendEstimacion;
  tipoNombre: string;
  factura?: BackendFacturacionEstimacion;
  isBusy: boolean;
  downloadingCfdiKey: string | null;
  isSuperintendente: boolean;
  isSupervisor: boolean;
  isResidente: boolean;
  canRegisterManualPayment: boolean;
  onViewDetalle: (idEstimacion: number) => void;
  onExportExcel: (est: BackendEstimacion) => void;
  onEditOrSubsanar: (est: BackendEstimacion) => void;
  onDeleteBorrador: (est: BackendEstimacion) => void;
  onEnviarRevision: (est: BackendEstimacion) => void;
  onDictaminar: (est: BackendEstimacion, decision: 'APROBADA' | 'RECHAZADA') => void;
  onAutorizarPago: (est: BackendEstimacion) => void;
  onOpenCfdiModal: (est: BackendEstimacion) => void;
  onOpenPagoModal: (est: BackendEstimacion, factura: BackendFacturacionEstimacion) => void;
  onDownloadCfdi: (
    factura: BackendFacturacionEstimacion,
    categoria: 'FACTURA_PDF' | 'FACTURA_XML'
  ) => void;
  onNavigateSection?: (section: string) => void;
}

/**
 * Formatea fechas ISO de estimaciones evitando el desfase de zona horaria (-06:00)
 * cuando el backend entrega fechas puras (YYYY-MM-DD) o marcas a medianoche (00:00:00).
 */
function formatEstimacionTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const trimmed = iso.trim();

  const dateOnlyOrMidnight =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ]00:00(?::00(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i.exec(
      trimmed
    );
  if (dateOnlyOrMidnight) {
    const [, y, m, d] = dateOnlyOrMidnight;
    const localDate = new Date(Number(y), Number(m) - 1, Number(d));
    if (!Number.isNaN(localDate.getTime())) {
      return localDate.toLocaleDateString('es-MX', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      });
    }
  }

  // Fecha y hora sin zona horaria explícita: interpretar como hora local
  const naiveDateTime = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(trimmed);
  const hasExplicitTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const d =
    naiveDateTime && !hasExplicitTz
      ? new Date(
          Number(naiveDateTime[1]),
          Number(naiveDateTime[2]) - 1,
          Number(naiveDateTime[3]),
          Number(naiveDateTime[4]),
          Number(naiveDateTime[5]),
          Number(naiveDateTime[6] ?? 0)
        )
      : new Date(trimmed);

  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Tarjeta individual de una estimación en el listado principal.
 * Muestra el desglose financiero, comprobantes CFDI descargables, observaciones de rechazo
 * y la barra de acciones habilitadas según el rol en sesión y el estatus de la máquina de estados.
 */
export const EstimacionCard: React.FC<EstimacionCardProps> = ({
  est,
  tipoNombre,
  factura,
  isBusy,
  downloadingCfdiKey,
  isSuperintendente,
  isSupervisor,
  isResidente,
  canRegisterManualPayment,
  onViewDetalle,
  onExportExcel,
  onEditOrSubsanar,
  onDeleteBorrador,
  onEnviarRevision,
  onDictaminar,
  onAutorizarPago,
  onOpenCfdiModal,
  onOpenPagoModal,
  onDownloadCfdi,
  onNavigateSection,
}) => {
  const statusClave = (est.clave_estatus ?? 'BORRADOR') as BadgeVariant;
  const isBorrador = statusClave === 'BORRADOR';
  const isRechazada = statusClave === 'RECHAZADA';
  const isEnRevision = statusClave === 'EN_REVISION';
  const isAprobada = statusClave === 'APROBADA';
  const isAutorizadaPago = statusClave === 'AUTORIZADA_PAGO';

  return (
    <article className="bg-surface border border-line rounded-xl p-5 space-y-3.5 text-xs">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-accent">
              {tipoNombre} #{est.numero_estimacion}
            </span>
            <StatusBadge status={statusClave} />
            {est.version_subsanacion > 1 && (
              <span className="px-2 py-0.5 rounded bg-subtle text-[10px] font-mono text-fg-muted">
                Versión {est.version_subsanacion}
              </span>
            )}
            {factura && (
              <div className="inline-flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-info-bg text-accent text-[10px] font-semibold">
                  <Receipt className="w-3 h-3" />
                  CFDI: {factura.folio_fiscal}
                </span>
                <button
                  type="button"
                  disabled={downloadingCfdiKey === `FACTURA_PDF-${factura.id_factura}`}
                  onClick={() => onDownloadCfdi(factura, 'FACTURA_PDF')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-line-strong bg-canvas hover:border-brand text-[10px] font-semibold text-accent cursor-pointer disabled:opacity-50"
                >
                  {downloadingCfdiKey === `FACTURA_PDF-${factura.id_factura}` ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  disabled={downloadingCfdiKey === `FACTURA_XML-${factura.id_factura}`}
                  onClick={() => onDownloadCfdi(factura, 'FACTURA_XML')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-line-strong bg-canvas hover:border-brand text-[10px] font-semibold text-accent cursor-pointer disabled:opacity-50"
                >
                  {downloadingCfdiKey === `FACTURA_XML-${factura.id_factura}` ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>XML</span>
                </button>
                {onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('cierre')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium text-fg-muted hover:text-accent hover:underline cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>Ver en Documentos</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-fg-muted">
            <span>
              Periodo:{' '}
              <strong className="text-fg-soft">
                {est.periodo_inicio} al {est.periodo_fin}
              </strong>
            </span>
            <span>
              Presentación: <strong>{est.fecha_presentacion}</strong>
            </span>
            <span>
              Última modificación:{' '}
              <strong>{formatEstimacionTimestamp(est.fecha_ultima_modificacion)}</strong>
            </span>
          </div>
        </div>

        {/* Totales rápidos */}
        <div className="text-left lg:text-right shrink-0">
          <p className="text-[11px] text-fg-muted">
            Bruto: <strong>{formatMXN(est.monto_bruto)}</strong> · Amort.: -
            {formatMXN(est.monto_amortizacion)} · IVA: +{formatMXN(est.iva)} · SFP 0.5%: -
            {formatMXN(est.retencion_sfp)}
            {Number(est.retencion_atraso) > 0
              ? ` · Ret. atraso: -${formatMXN(est.retencion_atraso)}`
              : ''}
          </p>
          <p className="text-base font-bold text-ok-fg mt-0.5">
            Neto: {formatMXN(est.monto_neto)}
          </p>
        </div>
      </div>

      {/* Motivo de rechazo visible directamente en el listado cuando estado === RECHAZADA */}
      {isRechazada && est.ultimo_motivo_rechazo && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-danger-bg/60 border border-danger-line text-danger-fg flex items-start gap-2"
        >
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Motivo del rechazo: </span>
            <span>{est.ultimo_motivo_rechazo}</span>
          </div>
        </div>
      )}

      {/* Barra de acciones por rol y estatus */}
      <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onViewDetalle(est.id_estimacion)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong bg-canvas hover:border-brand font-medium text-fg-soft cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Ver carátula y revisiones</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onExportExcel(est)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong bg-canvas hover:border-brand font-medium text-ok-fg cursor-pointer disabled:opacity-50"
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>Exportar Excel</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* SUPERINTENDENTE: Editar / Eliminar borrador / Enviar a revisión */}
          {isSuperintendente && (isBorrador || isRechazada) && (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onEditOrSubsanar(est)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong hover:border-brand font-semibold text-fg-soft cursor-pointer disabled:opacity-50"
              >
                {isRechazada ? (
                  <RotateCcw className="w-3.5 h-3.5 text-accent" />
                ) : (
                  <Pencil className="w-3.5 h-3.5 text-accent" />
                )}
                <span>{isRechazada ? 'Subsanar estimación' : 'Editar borrador'}</span>
              </button>

              {isBorrador && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDeleteBorrador(est)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-danger-line text-danger-fg hover:bg-danger-bg font-medium cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar borrador</span>
                </button>
              )}

              <button
                type="button"
                disabled={isBusy}
                onClick={() => onEnviarRevision(est)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar a revisión</span>
              </button>
            </>
          )}

          {/* SUPERVISOR: Dictamen (Aprobar / Rechazar con SatFirmaModal) */}
          {isSupervisor && isEnRevision && (
            <>
              <button
                type="button"
                onClick={() => onDictaminar(est, 'RECHAZADA')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-danger-solid hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Rechazar (SAT)</span>
              </button>

              <button
                type="button"
                onClick={() => onDictaminar(est, 'APROBADA')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ok-solid hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Aprobar (SAT)</span>
              </button>
            </>
          )}

          {/* RESIDENTE: Autorizar pago con SatFirmaModal (APROBADA -> AUTORIZADA_PAGO) */}
          {isResidente && isAprobada && (
            <button
              type="button"
              onClick={() => onAutorizarPago(est)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Autorizar pago (SAT)</span>
            </button>
          )}

          {/* SUPERINTENDENTE: Subir CFDI (.pdf + .xml) cuando AUTORIZADA_PAGO sin factura */}
          {isSuperintendente && isAutorizadaPago && !factura && (
            <button
              type="button"
              onClick={() => onOpenCfdiModal(est)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Subir factura CFDI (PDF + XML)</span>
            </button>
          )}

          {/* RESIDENTE / ADMIN: Registro manual de pago (RF-RES-06) SOLO si AUTORIZADA_PAGO + factura registrada */}
          {canRegisterManualPayment && isAutorizadaPago && factura && (
            <button
              type="button"
              onClick={() => onOpenPagoModal(est, factura)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-ok-solid hover:bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Registrar pago manual</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
