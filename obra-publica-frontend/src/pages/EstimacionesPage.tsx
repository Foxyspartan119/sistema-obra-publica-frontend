import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useObra } from '../context/ObraContext';
import { exportarEstimacionExcel } from '../utils/excelExport';
import { SatFirmaModal, type SatFirmaPayload } from '../components/common/SatFirmaModal';
import { EstimacionDetalleModal } from '../components/obra/EstimacionDetalleModal';
import { EstimacionCard } from '../components/obra/estimaciones/EstimacionCard';
import {
  EstimacionEditorModal,
  type EstimacionDetalleSeed,
} from '../components/obra/estimaciones/EstimacionEditorModal';
import { EstimacionCfdiModal } from '../components/obra/estimaciones/EstimacionCfdiModal';
import { EstimacionPagoModal } from '../components/obra/estimaciones/EstimacionPagoModal';
import { useToast } from '../components/common/ToastProvider';
import {
  estimacionesService,
  type BackendAlertaPlazoRevision,
  type BackendEstimacion,
  type BackendFacturacionEstimacion,
} from '../services/estimaciones.service';
import { obrasService, type BackendConceptoObra } from '../services/obras.service';
import { adminService, type BackendTipoEstimacion } from '../services/admin.service';
import { formatMXN, triggerBlobDownload } from '../utils/formatters';

type FirmaActionIntent =
  | { kind: 'DICTAMINAR'; est: BackendEstimacion; decision: 'APROBADA' | 'RECHAZADA' }
  | { kind: 'AUTORIZAR_PAGO'; est: BackendEstimacion };

interface EstimacionesPageProps {
  onNavigateSection?: (section: string) => void;
}

/**
 * Módulo de Estimaciones y Control de Pagos.
 * Orquesta el ciclo financiero completo (BORRADOR → EN_REVISION → APROBADA/RECHAZADA →
 * AUTORIZADA_PAGO → CFDI → LIQUIDADA), alertas de 15 días, exportación a Excel y firmas SAT.
 */
export const EstimacionesPage: React.FC<EstimacionesPageProps> = ({
  onNavigateSection,
}) => {
  const { user } = useAuth();
  const { selectedObra, hasSelectedObra, selectedContrato } = useObra();
  const { notifySuccess, notifyError } = useToast();

  const idObraNum = useMemo(() => {
    const id = selectedObra.idObra ?? Number(selectedObra.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  }, [selectedObra.id, selectedObra.idObra]);

  const isSuperintendente = user?.rol === 'SUPERINTENDENTE';
  const isSupervisor = user?.rol === 'SUPERVISOR';
  const isResidente = user?.rol === 'RESIDENTE';
  const isAdmin = user?.rol === 'ADMINISTRADOR';
  const isDirectivo = user?.rol === 'DIRECTIVO';
  const canRegisterManualPayment = isResidente || isAdmin;
  const canSeeAlertasPlazo = isSupervisor || isResidente || isDirectivo || isAdmin;

  // Datos desde FastAPI
  const [estimaciones, setEstimaciones] = useState<BackendEstimacion[]>([]);
  const [tiposEstimacion, setTiposEstimacion] = useState<BackendTipoEstimacion[]>([]);
  const [conceptosObra, setConceptosObra] = useState<BackendConceptoObra[]>([]);
  const [alertasPlazo, setAlertasPlazo] = useState<BackendAlertaPlazoRevision[]>([]);
  const [facturasByEstId, setFacturasByEstId] = useState<
    Record<number, BackendFacturacionEstimacion>
  >({});

  const [tipoFilterId, setTipoFilterId] = useState<number | 'TODOS'>('TODOS');
  const [loading, setLoading] = useState(true);
  const [busyEstId, setBusyEstId] = useState<number | null>(null);
  const [downloadingCfdiKey, setDownloadingCfdiKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Estado de modales activos
  const [detailTargetId, setDetailTargetId] = useState<number | null>(null);
  const [firmaIntent, setFirmaIntent] = useState<FirmaActionIntent | null>(null);
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [editingEst, setEditingEst] = useState<BackendEstimacion | null>(null);
  const [editingInitialDetalles, setEditingInitialDetalles] = useState<EstimacionDetalleSeed[]>(
    []
  );
  const [cfdiTarget, setCfdiTarget] = useState<BackendEstimacion | null>(null);
  const [pagoTarget, setPagoTarget] = useState<{
    est: BackendEstimacion;
    defaultMonto: number | string;
  } | null>(null);

  /** Consulta los comprobantes CFDI únicamente para estimaciones autorizadas o liquidadas. */
  const fetchFacturasParaAutorizadas = useCallback(async (list: BackendEstimacion[]) => {
    const candidates = list.filter(
      (e) =>
        e.clave_estatus === 'AUTORIZADA_PAGO' ||
        e.clave_estatus === 'LIQUIDADA'
    );
    if (candidates.length === 0) {
      setFacturasByEstId({});
      return;
    }

    const entries = await Promise.all(
      candidates.map(async (e) => {
        try {
          const f = await estimacionesService.getFacturacion(e.id_estimacion);
          return [e.id_estimacion, f] as const;
        } catch {
          return null;
        }
      })
    );

    const map: Record<number, BackendFacturacionEstimacion> = {};
    for (const entry of entries) {
      if (entry) map[entry[0]] = entry[1];
    }
    setFacturasByEstId(map);
  }, []);

  /** Recarga en paralelo estimaciones, tipos, conceptos, alertas de plazo y facturas CFDI. */
  const loadEstimacionesData = useCallback(async () => {
    if (!idObraNum) {
      setEstimaciones([]);
      setConceptosObra([]);
      setAlertasPlazo([]);
      setFacturasByEstId({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const [estList, tiposList, concList, alertasList] = await Promise.all([
        estimacionesService.listByObra(
          idObraNum,
          tipoFilterId === 'TODOS' ? undefined : tipoFilterId
        ),
        adminService.listTiposEstimacion().catch(() => [] as BackendTipoEstimacion[]),
        obrasService.listConceptosObra(idObraNum).catch(() => [] as BackendConceptoObra[]),
        canSeeAlertasPlazo
          ? estimacionesService
              .listAlertasPlazo(idObraNum)
              .catch(() => [] as BackendAlertaPlazoRevision[])
          : Promise.resolve([] as BackendAlertaPlazoRevision[]),
      ]);

      setEstimaciones(estList);
      setTiposEstimacion(tiposList);
      setConceptosObra(concList);
      setAlertasPlazo(alertasList);
      await fetchFacturasParaAutorizadas(estList);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el módulo de estimaciones desde el servidor.'
      );
    } finally {
      setLoading(false);
    }
  }, [idObraNum, tipoFilterId, canSeeAlertasPlazo, fetchFacturasParaAutorizadas]);

  useEffect(() => {
    let cancelled = false;

    if (!idObraNum) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setEstimaciones([]);
          setConceptosObra([]);
          setAlertasPlazo([]);
          setFacturasByEstId({});
          setLoading(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const fetchInitial = async () => {
      try {
        const [estList, tiposList, concList, alertasList] = await Promise.all([
          estimacionesService.listByObra(
            idObraNum,
            tipoFilterId === 'TODOS' ? undefined : tipoFilterId
          ),
          adminService.listTiposEstimacion().catch(() => [] as BackendTipoEstimacion[]),
          obrasService.listConceptosObra(idObraNum).catch(() => [] as BackendConceptoObra[]),
          canSeeAlertasPlazo
            ? estimacionesService
                .listAlertasPlazo(idObraNum)
                .catch(() => [] as BackendAlertaPlazoRevision[])
            : Promise.resolve([] as BackendAlertaPlazoRevision[]),
        ]);

        if (cancelled) return;
        setEstimaciones(estList);
        setTiposEstimacion(tiposList);
        setConceptosObra(concList);
        setAlertasPlazo(alertasList);
        setErrorMsg(null);
        await fetchFacturasParaAutorizadas(estList);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar el módulo de estimaciones desde el servidor.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [idObraNum, tipoFilterId, canSeeAlertasPlazo, fetchFacturasParaAutorizadas]);

  const tiposById = useMemo(() => {
    const map: Record<number, BackendTipoEstimacion> = {};
    for (const t of tiposEstimacion) map[t.id_tipo_estimacion] = t;
    return map;
  }, [tiposEstimacion]);

  const defaultEditorTipoId =
    tipoFilterId !== 'TODOS'
      ? String(tipoFilterId)
      : tiposEstimacion[0]
      ? String(tiposEstimacion[0].id_tipo_estimacion)
      : '';

  const openCreateBorradorModal = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setEditingEst(null);
    setEditingInitialDetalles([]);
    setShowEditorModal(true);
  };

  /** Carga los conceptos actuales de la estimación antes de abrir el modal de edición/subsanación. */
  const openEditOrSubsanarModal = async (est: BackendEstimacion) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyEstId(est.id_estimacion);
    try {
      const detalle = await estimacionesService.getDetalle(est.id_estimacion);
      setEditingEst(est);
      setEditingInitialDetalles(detalle.detalles);
      setShowEditorModal(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el detalle de la estimación para edición.'
      );
    } finally {
      setBusyEstId(null);
    }
  };

  const handleDeleteBorrador = async (est: BackendEstimacion) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyEstId(est.id_estimacion);
    try {
      await estimacionesService.deleteBorrador(est.id_estimacion);
      const msg = `Borrador de Estimación #${est.numero_estimacion} eliminado correctamente.`;
      setSuccessMsg(msg);
      notifySuccess('Eliminar borrador', msg);
      await loadEstimacionesData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo eliminar el borrador.';
      setErrorMsg(msg);
      notifyError('Eliminar borrador', msg);
    } finally {
      setBusyEstId(null);
    }
  };

  const handleEnviarRevision = async (est: BackendEstimacion) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyEstId(est.id_estimacion);
    try {
      await estimacionesService.enviarRevision(est.id_estimacion);
      const msg = `Estimación #${est.numero_estimacion} enviada a EN_REVISION para dictamen de Supervisión.`;
      setSuccessMsg(msg);
      notifySuccess('Enviar estimación a revisión', msg);
      await loadEstimacionesData();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo enviar la estimación a revisión.';
      setErrorMsg(msg);
      notifyError('Enviar estimación a revisión', msg);
    } finally {
      setBusyEstId(null);
    }
  };

  /** Ejecuta el dictamen de Supervisión (APROBADA/RECHAZADA) o la autorización de pago del Residente. */
  const handleConfirmSatFirma = async (payload: SatFirmaPayload) => {
    if (!firmaIntent) return;

    if (firmaIntent.kind === 'DICTAMINAR') {
      const { est, decision } = firmaIntent;
      const rev = await estimacionesService.dictaminar(est.id_estimacion, {
        estatus_dictamen: decision,
        correo_confirmacion: payload.correo_confirmacion,
        password_confirmacion: payload.password_confirmacion,
        monto_autorizado_neto:
          decision === 'APROBADA' ? Number(est.monto_neto) : undefined,
        observaciones_rechazo:
          decision === 'RECHAZADA' ? payload.motivo : undefined,
      });

      const qualityNote =
        rev.advertencias_calidad.length > 0
          ? ` (${rev.advertencias_calidad.length} advertencia(s) de calidad registradas)`
          : '';
      const msg =
        decision === 'APROBADA'
          ? `Estimación #${est.numero_estimacion} APROBADA con firma SAT de Supervisión${qualityNote}.`
          : `Estimación #${est.numero_estimacion} RECHAZADA y devuelta a Superintendente para subsanación.`;
      setSuccessMsg(msg);
      notifySuccess(
        decision === 'APROBADA' ? 'Dictamen SAT (Aprobada)' : 'Dictamen SAT (Rechazada)',
        msg
      );
    } else if (firmaIntent.kind === 'AUTORIZAR_PAGO') {
      const { est } = firmaIntent;
      await estimacionesService.autorizarPago(est.id_estimacion, {
        correo_confirmacion: payload.correo_confirmacion,
        password_confirmacion: payload.password_confirmacion,
      });
      const msg = `Estimación #${est.numero_estimacion} marcada como AUTORIZADA_PAGO con firma SAT del Residente (pendiente CFDI y registro manual de pago).`;
      setSuccessMsg(msg);
      notifySuccess('Autorización de pago SAT', msg);
    }

    setFirmaIntent(null);
    await loadEstimacionesData();
  };

  const handleExportExcel = async (est: BackendEstimacion) => {
    setBusyEstId(est.id_estimacion);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await exportarEstimacionExcel(est.id_estimacion);
      const msg = `Carátula exportada correctamente (${res.fileName}).`;
      setSuccessMsg(msg);
      notifySuccess('Exportar estimación Excel', msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo exportar la estimación en formato Excel (.xlsx).';
      setErrorMsg(msg);
      notifyError('Exportar estimación Excel', msg);
    } finally {
      setBusyEstId(null);
    }
  };

  const handleDownloadCfdiFile = async (
    factura: BackendFacturacionEstimacion,
    categoria: 'FACTURA_PDF' | 'FACTURA_XML'
  ) => {
    if (!idObraNum) return;
    const key = `${categoria}-${factura.id_factura}`;
    setDownloadingCfdiKey(key);
    try {
      const { blob, fileName } = await obrasService.downloadDocumentoObra(
        idObraNum,
        categoria,
        factura.id_factura
      );
      const ext = categoria === 'FACTURA_PDF' ? 'pdf' : 'xml';
      const resolvedName = fileName || `CFDI_${factura.folio_fiscal}.${ext}`;
      triggerBlobDownload(blob, resolvedName);
      notifySuccess('Descargar comprobante CFDI', `Archivo "${resolvedName}" descargado.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el archivo CFDI desde el servidor.';
      setErrorMsg(msg);
      notifyError('Descargar comprobante CFDI', msg);
    } finally {
      setDownloadingCfdiKey(null);
    }
  };

  /** Consolida y deduplica advertencias de calidad presentes en las estimaciones cargadas. */
  const globalAdvertenciasCalidad = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const est of estimaciones) {
      for (const adv of est.advertencias_calidad) {
        const clean = adv.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          list.push(clean);
        }
      }
    }
    return list;
  }, [estimaciones]);

  const resumenTotales = useMemo(() => {
    const bruto = estimaciones.reduce((s, e) => s + Number(e.monto_bruto ?? 0), 0);
    const neto = estimaciones.reduce((s, e) => s + Number(e.monto_neto ?? 0), 0);
    const liquidadas = estimaciones
      .filter((e) => e.clave_estatus === 'LIQUIDADA')
      .reduce((s, e) => s + Number(e.monto_neto ?? 0), 0);
    return { bruto, neto, liquidadas };
  }, [estimaciones]);

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            {hasSelectedObra
              ? `${selectedObra.nombre} · Contrato ${selectedContrato?.numero_contrato ?? selectedObra.contrato} · Ciclo financiero y CFDI`
              : 'Módulo de Estimaciones y Pagos'}
          </p>
          <h1 className="text-2xl font-normal text-fg tracking-tight mt-0.5">
            Estimaciones y Control de Pagos
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadEstimacionesData()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line-strong bg-surface hover:border-brand text-xs font-medium text-fg-soft cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          {isSuperintendente && (
            <button
              type="button"
              disabled={!idObraNum}
              onClick={openCreateBorradorModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva estimación (Borrador)</span>
            </button>
          )}
        </div>
      </div>

      {/* Tarjetas de resumen financiero */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="bg-surface border border-line rounded-xl p-4">
          <span className="text-fg-muted block">Total Bruto Estimado</span>
          <strong className="text-lg text-fg mt-0.5 block">
            {formatMXN(resumenTotales.bruto)}
          </strong>
          <span className="text-[10px] text-fg-muted">
            {estimaciones.length} estimación(es) en filtro actual
          </span>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <span className="text-fg-muted block">Total Neto (IVA 16% · Ret. 0.5% SFP)</span>
          <strong className="text-lg text-accent mt-0.5 block">
            {formatMXN(resumenTotales.neto)}
          </strong>
          <span className="text-[10px] text-fg-muted">Importe neto consolidado</span>
        </div>
        <div className="bg-surface border border-line rounded-xl p-4">
          <span className="text-fg-muted block">Monto Liquidado</span>
          <strong className="text-lg text-ok-fg mt-0.5 block">
            {formatMXN(resumenTotales.liquidadas)}
          </strong>
          <span className="text-[10px] text-fg-muted">Pagos manuales confirmados</span>
        </div>
      </div>

      {/* Banner global único de advertencias de pruebas de laboratorio rechazadas */}
      {globalAdvertenciasCalidad.length > 0 && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-warn-bg/70 border border-warn-line text-warn-fg flex items-start gap-2.5 text-xs"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Advertencia de calidad en la obra ({globalAdvertenciasCalidad.length} observación(es)
              de laboratorio):
            </p>
            <ul className="list-disc pl-4 text-[11px] space-y-0.5">
              {globalAdvertenciasCalidad.map((adv, idx) => (
                <li key={idx}>{adv}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Alertas de plazo de 15 días (RF-SUP-06) */}
      {alertasPlazo.length > 0 && (
        <div className="space-y-2">
          {alertasPlazo.map((alerta) => {
            const isCritical = alerta.dias_transcurridos >= 15;
            return (
              <div
                key={alerta.id_revision}
                role="alert"
                className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  isCritical
                    ? 'bg-danger-bg border-danger-line text-danger-fg'
                    : 'bg-warn-bg border-warn-line text-warn-fg'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    <strong>Estimación #{alerta.numero_estimacion}:</strong> {alerta.mensaje}
                  </span>
                </div>
                <span className="font-mono font-semibold text-[11px]">
                  {alerta.dias_transcurridos} días transcurridos · {alerta.nivel_alerta}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Feedback */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 p-3 rounded-lg bg-danger-bg border border-danger-line text-danger-fg text-xs"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start justify-between gap-3 p-3 rounded-lg bg-ok-bg border border-ok-line text-ok-fg text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Filtros por tipo de estimación */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => {
            if (tipoFilterId === 'TODOS') return;
            setLoading(true);
            setTipoFilterId('TODOS');
          }}
          className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
            tipoFilterId === 'TODOS'
              ? 'bg-brand text-white'
              : 'bg-surface border border-line text-fg-soft hover:border-brand'
          }`}
        >
          Todas
        </button>
        {tiposEstimacion.map((t) => (
          <button
            key={t.id_tipo_estimacion}
            type="button"
            onClick={() => {
              if (tipoFilterId === t.id_tipo_estimacion) return;
              setLoading(true);
              setTipoFilterId(t.id_tipo_estimacion);
            }}
            className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
              tipoFilterId === t.id_tipo_estimacion
                ? 'bg-brand text-white'
                : 'bg-surface border border-line text-fg-soft hover:border-brand'
            }`}
          >
            {t.nombre}
          </button>
        ))}
      </div>

      {/* Listado de Estimaciones */}
      {loading ? (
        <div className="bg-surface border border-line rounded-xl p-10 flex flex-col items-center justify-center gap-2 text-xs text-fg-muted">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          <span>Consultando estimaciones de la obra...</span>
        </div>
      ) : !idObraNum ? (
        <div className="bg-surface border border-line rounded-xl p-10 text-center text-xs text-fg-muted">
          Selecciona una obra en &quot;Mis Obras&quot; para gestionar sus estimaciones.
        </div>
      ) : estimaciones.length === 0 ? (
        <div className="bg-surface border border-line rounded-xl p-10 text-center space-y-2 text-xs text-fg-muted">
          <Calculator className="w-7 h-7 mx-auto text-fg-muted" />
          <p className="font-semibold text-fg">Sin estimaciones registradas</p>
          <p>
            No hay estimaciones para el filtro actual.
            {isSuperintendente ? ' Crea un borrador con "Nueva estimación (Borrador)".' : ''}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {estimaciones.map((est) => {
            const tipoNombre =
              tiposById[est.id_tipo_estimacion]?.nombre ??
              est.clave_tipo_estimacion ??
              'Estimación';
            return (
              <EstimacionCard
                key={est.id_estimacion}
                est={est}
                tipoNombre={tipoNombre}
                factura={facturasByEstId[est.id_estimacion]}
                isBusy={busyEstId === est.id_estimacion}
                downloadingCfdiKey={downloadingCfdiKey}
                isSuperintendente={isSuperintendente}
                isSupervisor={isSupervisor}
                isResidente={isResidente}
                canRegisterManualPayment={canRegisterManualPayment}
                onViewDetalle={setDetailTargetId}
                onExportExcel={(target) => void handleExportExcel(target)}
                onEditOrSubsanar={(target) => void openEditOrSubsanarModal(target)}
                onDeleteBorrador={(target) => void handleDeleteBorrador(target)}
                onEnviarRevision={(target) => void handleEnviarRevision(target)}
                onDictaminar={(target, decision) =>
                  setFirmaIntent({ kind: 'DICTAMINAR', est: target, decision })
                }
                onAutorizarPago={(target) =>
                  setFirmaIntent({ kind: 'AUTORIZAR_PAGO', est: target })
                }
                onOpenCfdiModal={(target) => setCfdiTarget(target)}
                onOpenPagoModal={(target, factura) =>
                  setPagoTarget({
                    est: target,
                    defaultMonto: factura.monto_factura ?? target.monto_neto,
                  })
                }
                onDownloadCfdi={(factura, categoria) =>
                  void handleDownloadCfdiFile(factura, categoria)
                }
                onNavigateSection={onNavigateSection}
              />
            );
          })}
        </div>
      )}

      {/* MODAL 1: CREAR BORRADOR / CORREGIR ESTIMACIÓN */}
      {showEditorModal && idObraNum && (
        <EstimacionEditorModal
          idObra={idObraNum}
          editingEst={editingEst}
          initialDetalles={editingInitialDetalles}
          defaultTipoId={defaultEditorTipoId}
          tiposEstimacion={tiposEstimacion}
          estimaciones={estimaciones}
          conceptosObra={conceptosObra}
          defaultAmortizacionPct={
            selectedContrato?.anticipos_por_ejercicio?.[0]?.porcentaje_amortizacion
          }
          onClose={() => {
            setShowEditorModal(false);
            setEditingEst(null);
            setEditingInitialDetalles([]);
          }}
          onSaved={async (msg) => {
            setSuccessMsg(msg);
            setShowEditorModal(false);
            setEditingEst(null);
            setEditingInitialDetalles([]);
            await loadEstimacionesData();
          }}
          onError={setErrorMsg}
        />
      )}

      {/* MODAL 2: SUBIDA FÍSICA DE CFDI (.pdf + .xml) (RF-SUPT-05) */}
      {cfdiTarget && (
        <EstimacionCfdiModal
          target={cfdiTarget}
          onClose={() => setCfdiTarget(null)}
          onUploaded={async (msg) => {
            setSuccessMsg(msg);
            setCfdiTarget(null);
            await loadEstimacionesData();
          }}
        />
      )}

      {/* MODAL 3: REGISTRO MANUAL DE PAGO (RF-RES-06) */}
      {pagoTarget && (
        <EstimacionPagoModal
          target={pagoTarget.est}
          defaultMonto={pagoTarget.defaultMonto}
          onClose={() => setPagoTarget(null)}
          onPaid={async (msg) => {
            setSuccessMsg(msg);
            setPagoTarget(null);
            await loadEstimacionesData();
          }}
        />
      )}

      {/* MODAL 4: VER CARÁTULA, CONCEPTOS Y REVISIONES */}
      <EstimacionDetalleModal
        idEstimacion={detailTargetId}
        onClose={() => setDetailTargetId(null)}
      />

      {/* MODAL 5: FIRMA ELECTRÓNICA SAT (DICTAMEN SUPERVISOR / AUTORIZACIÓN RESIDENTE) */}
      <SatFirmaModal
        open={firmaIntent !== null}
        title={
          firmaIntent?.kind === 'DICTAMINAR'
            ? firmaIntent.decision === 'APROBADA'
              ? `Aprobar Estimación #${firmaIntent.est.numero_estimacion} (Supervisión)`
              : `Rechazar Estimación #${firmaIntent.est.numero_estimacion} (Supervisión)`
            : firmaIntent?.kind === 'AUTORIZAR_PAGO'
            ? `Autorizar Pago · Estimación #${firmaIntent.est.numero_estimacion} (Residente)`
            : ''
        }
        description={
          firmaIntent?.kind === 'DICTAMINAR'
            ? firmaIntent.decision === 'APROBADA'
              ? 'Al sellar este dictamen de aprobación, la estimación pasará a APROBADA para autorización final del Residente.'
              : 'Al rechazar esta estimación, se devolverá al Superintendente mostrando visible el motivo de rechazo para subsanación.'
            : 'Al autorizar el pago con tu firma SAT, la estimación cambiará a AUTORIZADA_PAGO (no se marcará como liquidada hasta registrar CFDI y pago manual).'
        }
        summaryItems={
          firmaIntent
            ? [
                {
                  label: 'Estimación',
                  value: `Estimación #${firmaIntent.est.numero_estimacion}`,
                },
                {
                  label: 'Periodo',
                  value: `${firmaIntent.est.periodo_inicio} al ${firmaIntent.est.periodo_fin}`,
                },
                {
                  label: 'Monto Bruto',
                  value: formatMXN(firmaIntent.est.monto_bruto),
                },
                {
                  label: 'Monto Neto',
                  value: formatMXN(firmaIntent.est.monto_neto),
                },
              ]
            : []
        }
        warningMessages={
          firmaIntent?.kind === 'DICTAMINAR'
            ? firmaIntent.est.advertencias_calidad
            : []
        }
        tone={
          firmaIntent?.kind === 'DICTAMINAR' && firmaIntent.decision === 'RECHAZADA'
            ? 'danger'
            : 'brand'
        }
        confirmLabel={
          firmaIntent?.kind === 'DICTAMINAR'
            ? firmaIntent.decision === 'APROBADA'
              ? 'Firmar aprobación'
              : 'Firmar rechazo'
            : 'Autorizar pago (SAT)'
        }
        requireReason={
          firmaIntent?.kind === 'DICTAMINAR' && firmaIntent.decision === 'RECHAZADA'
        }
        reasonLabel="Motivo y observaciones técnicas de rechazo"
        onCancel={() => setFirmaIntent(null)}
        onSign={handleConfirmSatFirma}
      />
    </div>
  );
};
