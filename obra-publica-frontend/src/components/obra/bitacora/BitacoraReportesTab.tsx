import React, { useState } from 'react';
import {
  Camera,
  Download,
  FolderOpen,
  Loader2,
  Pencil,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { StatusBadge, type BadgeVariant } from '../../common/StatusBadge';
import { FileDropzone } from '../../common/FileDropzone';
import { useToast } from '../../common/ToastProvider';
import {
  bitacoraService,
  type BackendReporteDiario,
  type ClimaBackend,
  type IncidenteEstatusBackend,
} from '../../../services/bitacora.service';
import { blockNegativeKey, getFileDisplayName } from '../../../utils/formatters';

const MIN_FOTOS_REPORTE_DIARIO = 5;
const MAX_2_DECIMALES_REGEX = /^\d+(\.\d{1,2})?$/;

const INCIDENCIA_BADGE: Record<IncidenteEstatusBackend, { label: string; cls: string }> = {
  CREADO: { label: 'CREADO (Rojo)', cls: 'bg-danger-bg text-danger-fg border-danger-line' },
  EMITIDO: { label: 'EMITIDO (Ámbar)', cls: 'bg-warn-bg text-warn-fg border-warn-line' },
  ATENDIDO: { label: 'ATENDIDO (Verde)', cls: 'bg-ok-bg text-ok-fg border-ok-line' },
};

interface BitacoraReportesTabProps {
  idObraNum: number | null;
  reportes: BackendReporteDiario[];
  reportesPage: number;
  pageSize: number;
  loading: boolean;
  isSupervisor: boolean;
  isOperationalRole: boolean;
  isDirectivo: boolean;
  downloadingDocKey: string | null;
  onSignReporte: (rep: BackendReporteDiario) => void;
  onDownloadEvidencia: (idEvidencia: number, fallbackName: string) => void;
  onError: (msg: string) => void;
  onDataChanged: () => Promise<void>;
  onNavigateSection?: (section: string) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

/**
 * Pestaña de Reportes Diarios de Supervisión (ciclo BORRADOR → ENVIADO → FIRMADO).
 * Concentra el formulario de alta/edición del Supervisor (clima, recursos, avance con
 * máximo 2 decimales, incidentes y fotografías) junto con el historial paginado.
 */
export const BitacoraReportesTab: React.FC<BitacoraReportesTabProps> = ({
  idObraNum,
  reportes,
  reportesPage,
  pageSize,
  loading,
  isSupervisor,
  isOperationalRole,
  isDirectivo,
  downloadingDocKey,
  onSignReporte,
  onDownloadEvidencia,
  onError,
  onDataChanged,
  onNavigateSection,
  onPrevPage,
  onNextPage,
}) => {
  const { notifySuccess, notifyError } = useToast();

  // Estado del formulario de borrador / edición de reporte diario
  const [editingReporte, setEditingReporte] = useState<BackendReporteDiario | null>(null);
  const [repFecha, setRepFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [repActividades, setRepActividades] = useState('');
  const [repClima, setRepClima] = useState<ClimaBackend>('SOLEADO');
  const [repHorasLluvia, setRepHorasLluvia] = useState('0');
  const [repMaquinaria, setRepMaquinaria] = useState('0');
  const [repEquipo, setRepEquipo] = useState('0');
  const [repPersonal, setRepPersonal] = useState('0');
  const [repAvance, setRepAvance] = useState('0');
  const [repHuboIncidente, setRepHuboIncidente] = useState(false);
  const [repIncidenteSuceso, setRepIncidenteSuceso] = useState('');
  const [repIncidenteAccion, setRepIncidenteAccion] = useState('');
  const [repIncidenteEstatus, setRepIncidenteEstatus] =
    useState<IncidenteEstatusBackend>('CREADO');
  const [repFiles, setRepFiles] = useState<File[]>([]);
  const [repFieldErrors, setRepFieldErrors] = useState<Record<string, string>>({});
  const [savingReporte, setSavingReporte] = useState(false);
  const [busyReporteId, setBusyReporteId] = useState<number | null>(null);
  const [deletingEvidenciaId, setDeletingEvidenciaId] = useState<number | null>(null);

  const resetReporteForm = () => {
    setEditingReporte(null);
    setRepFecha(new Date().toISOString().slice(0, 10));
    setRepActividades('');
    setRepClima('SOLEADO');
    setRepHorasLluvia('0');
    setRepMaquinaria('0');
    setRepEquipo('0');
    setRepPersonal('0');
    setRepAvance('0');
    setRepHuboIncidente(false);
    setRepIncidenteSuceso('');
    setRepIncidenteAccion('');
    setRepIncidenteEstatus('CREADO');
    setRepFiles([]);
    setRepFieldErrors({});
  };

  /** Carga un reporte no firmado en el formulario superior para continuar editándolo. */
  const handleLoadReporteForEdit = (rep: BackendReporteDiario) => {
    setEditingReporte(rep);
    setRepFecha(rep.fecha_reporte);
    setRepActividades(rep.actividades_realizadas ?? '');
    setRepClima(((rep.clima ?? 'SOLEADO').toUpperCase() as ClimaBackend) || 'SOLEADO');
    setRepHorasLluvia(String(rep.horas_lluvia ?? 0));
    setRepMaquinaria(String(rep.maquinaria_cantidad ?? 0));
    setRepEquipo(String(rep.equipo_cantidad ?? 0));
    setRepPersonal(String(rep.personal_cantidad ?? 0));
    setRepAvance(String(rep.porcentaje_avance_reportado ?? 0));
    if (rep.incidentes.length > 0) {
      setRepHuboIncidente(true);
      setRepIncidenteSuceso(rep.incidentes[0].suceso);
      setRepIncidenteAccion(rep.incidentes[0].accion_solucion ?? '');
      setRepIncidenteEstatus(
        (rep.incidentes[0].clave_estatus as IncidenteEstatusBackend) || 'CREADO'
      );
    } else {
      setRepHuboIncidente(false);
      setRepIncidenteSuceso('');
      setRepIncidenteAccion('');
      setRepIncidenteEstatus('CREADO');
    }
    setRepFiles([]);
    setRepFieldErrors({});
  };

  /**
   * Valida las reglas de captura antes de persistir el reporte:
   * avance físico con máximo 2 decimales (sin redondeo automático), lluvia 0-24h y recursos >= 0.
   */
  const validateReporteForm = (): boolean => {
    const errs: Record<string, string> = {};
    if (!repFecha) errs.fecha = 'Selecciona la fecha del reporte.';
    const avanceTrim = repAvance.trim();
    const avanceNum = Number(avanceTrim);
    if (!avanceTrim || !MAX_2_DECIMALES_REGEX.test(avanceTrim)) {
      errs.avance =
        'Captura un porcentaje válido con máximo 2 decimales (ej. 12.50), sin redondeo automático.';
    } else if (Number.isNaN(avanceNum) || avanceNum < 0 || avanceNum > 100) {
      errs.avance = 'El avance físico debe estar entre 0 y 100%.';
    }
    const lluviaNum = Number(repHorasLluvia);
    if (Number.isNaN(lluviaNum) || lluviaNum < 0 || lluviaNum > 24) {
      errs.lluvia = 'Las horas de lluvia deben estar entre 0 y 24.';
    }
    if (Number(repMaquinaria) < 0 || Number(repEquipo) < 0 || Number(repPersonal) < 0) {
      errs.recursos = 'Los contadores de maquinaria, equipo y personal deben ser ≥ 0.';
    }
    if (repHuboIncidente && !repIncidenteSuceso.trim()) {
      errs.incidente = 'Describe el suceso del incidente registrado.';
    }
    setRepFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  /** Crea o actualiza el reporte diario y, si hay nuevas fotos seleccionadas, las sube al reporte guardado. */
  const handleSaveReporte = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idObraNum || !validateReporteForm()) return;

    const isRainy = repClima === 'LLUVIOSO' || repClima === 'TORMENTA';
    const incidentesPayload = repHuboIncidente
      ? [
          {
            suceso: repIncidenteSuceso.trim(),
            accion_solucion: repIncidenteAccion.trim() || null,
            clave_estatus: repIncidenteEstatus,
          },
        ]
      : [];

    setSavingReporte(true);
    const opName = editingReporte ? 'Actualizar reporte diario' : 'Crear reporte diario';
    try {
      let saved: BackendReporteDiario;
      if (editingReporte) {
        saved = await bitacoraService.updateReporteDiario(editingReporte.id_reporte, {
          actividades_realizadas: repActividades.trim() || null,
          clima: repClima,
          horas_lluvia: isRainy ? Number(repHorasLluvia) : 0,
          maquinaria_cantidad: Math.max(0, Math.floor(Number(repMaquinaria) || 0)),
          equipo_cantidad: Math.max(0, Math.floor(Number(repEquipo) || 0)),
          personal_cantidad: Math.max(0, Math.floor(Number(repPersonal) || 0)),
          porcentaje_avance_reportado: Number(repAvance),
          incidentes: incidentesPayload,
        });
      } else {
        saved = await bitacoraService.createReporteDiario({
          id_obra: idObraNum,
          fecha_reporte: repFecha,
          actividades_realizadas: repActividades.trim() || null,
          clima: repClima,
          horas_lluvia: isRainy ? Number(repHorasLluvia) : 0,
          maquinaria_cantidad: Math.max(0, Math.floor(Number(repMaquinaria) || 0)),
          equipo_cantidad: Math.max(0, Math.floor(Number(repEquipo) || 0)),
          personal_cantidad: Math.max(0, Math.floor(Number(repPersonal) || 0)),
          porcentaje_avance_reportado: Number(repAvance),
          incidentes: incidentesPayload,
        });
      }

      if (repFiles.length > 0) {
        await bitacoraService.uploadEvidencias({
          archivos: repFiles,
          idReporte: saved.id_reporte,
        });
      }

      notifySuccess(
        opName,
        `Reporte del ${saved.fecha_reporte} guardado en estado ${saved.estatus_reporte}.`
      );
      resetReporteForm();
      await onDataChanged();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo guardar el reporte diario.';
      onError(msg);
      notifyError(opName, msg);
    } finally {
      setSavingReporte(false);
    }
  };

  /** Promueve un reporte BORRADOR a ENVIADO verificando el requisito de al menos 5 fotografías. */
  const handleEnviarReporte = async (rep: BackendReporteDiario) => {
    if (rep.evidencias.length < MIN_FOTOS_REPORTE_DIARIO) {
      const msg = `El reporte del ${rep.fecha_reporte} tiene ${rep.evidencias.length} / ${MIN_FOTOS_REPORTE_DIARIO} fotos mínimas. Adjunta al menos ${MIN_FOTOS_REPORTE_DIARIO} fotografías (editando el borrador) antes de enviarlo.`;
      onError(msg);
      notifyError('Enviar reporte diario', msg);
      return;
    }

    setBusyReporteId(rep.id_reporte);
    try {
      const updated = await bitacoraService.enviarReporteDiario(rep.id_reporte);
      notifySuccess(
        'Enviar reporte diario',
        `Reporte del ${updated.fecha_reporte} enviado (listo para firma SAT).`
      );
      await onDataChanged();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo enviar el reporte diario.';
      onError(msg);
      notifyError('Enviar reporte diario', msg);
    } finally {
      setBusyReporteId(null);
    }
  };

  /** Valida el mínimo de fotografías antes de delegar la apertura del modal de firma SAT. */
  const handleOpenFirmaReporte = (rep: BackendReporteDiario) => {
    if (rep.evidencias.length < MIN_FOTOS_REPORTE_DIARIO) {
      const msg = `El reporte del ${rep.fecha_reporte} tiene ${rep.evidencias.length} / ${MIN_FOTOS_REPORTE_DIARIO} fotos mínimas. Adjunta al menos ${MIN_FOTOS_REPORTE_DIARIO} fotografías antes de firmarlo.`;
      onError(msg);
      notifyError('Firmar reporte diario', msg);
      return;
    }
    onSignReporte(rep);
  };

  /** Elimina una fotografía individual de un reporte diario que aún está en BORRADOR. */
  const handleDeleteEvidenciaReporte = async (idEvidencia: number) => {
    setDeletingEvidenciaId(idEvidencia);
    try {
      await bitacoraService.deleteEvidencia(idEvidencia);
      setEditingReporte((prev) =>
        prev
          ? {
              ...prev,
              evidencias: prev.evidencias.filter((ev) => ev.id_evidencia !== idEvidencia),
            }
          : null
      );
      notifySuccess('Quitar fotografía', 'Fotografía eliminada del borrador del reporte.');
      await onDataChanged();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar la fotografía del reporte diario.';
      onError(msg);
      notifyError('Quitar fotografía', msg);
    } finally {
      setDeletingEvidenciaId(null);
    }
  };

  /** Actualiza el semáforo de seguimiento de un incidente (CREADO / EMITIDO / ATENDIDO). */
  const handleUpdateIncidente = async (
    idIncidente: number,
    nuevoEstatus: IncidenteEstatusBackend
  ) => {
    try {
      await bitacoraService.updateIncidenteEstatus(idIncidente, {
        clave_estatus: nuevoEstatus,
      });
      notifySuccess(
        'Actualizar incidente',
        `Estatus del incidente #${idIncidente} actualizado a ${nuevoEstatus}.`
      );
      await onDataChanged();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo actualizar el estatus del incidente.';
      onError(msg);
      notifyError('Actualizar incidente', msg);
    }
  };

  const totalRepFotos = (editingReporte?.evidencias.length ?? 0) + repFiles.length;

  return (
    <div className="space-y-5">
      {isSupervisor && idObraNum && (
        <form
          onSubmit={(e) => void handleSaveReporte(e)}
          className="bg-surface border border-line rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-fg">
                {editingReporte
                  ? `Editar Reporte Diario (${editingReporte.fecha_reporte})`
                  : 'Nuevo Reporte Diario de Supervisión (Borrador)'}
              </h2>
              <p className="text-[11px] text-fg-muted">
                Ciclo operativo: BORRADOR → ENVIADO → FIRMADO con sello electrónico.
              </p>
            </div>
            {editingReporte && (
              <button
                type="button"
                onClick={resetReporteForm}
                className="text-xs text-accent underline cursor-pointer"
              >
                Cancelar edición
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Fecha del reporte *
              </label>
              <input
                type="date"
                disabled={Boolean(editingReporte) || savingReporte}
                value={repFecha}
                onChange={(e) => setRepFecha(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
              {repFieldErrors.fecha && (
                <p className="text-[11px] text-danger-fg mt-1">{repFieldErrors.fecha}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Avance físico reportado (% · máx. 2 decimales) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                disabled={savingReporte}
                onKeyDown={blockNegativeKey}
                value={repAvance}
                onChange={(e) => {
                  const val = e.target.value;
                  setRepAvance(val);
                  if (val.trim() && !MAX_2_DECIMALES_REGEX.test(val.trim())) {
                    setRepFieldErrors((p) => ({
                      ...p,
                      avance:
                        'Captura un porcentaje válido con máximo 2 decimales (ej. 12.50).',
                    }));
                  } else {
                    setRepFieldErrors((p) => ({ ...p, avance: '' }));
                  }
                }}
                placeholder="Ej. 45.25"
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
              {repFieldErrors.avance && (
                <p className="text-[11px] text-danger-fg mt-1">{repFieldErrors.avance}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Clima *
              </label>
              <select
                value={repClima}
                disabled={savingReporte}
                onChange={(e) => setRepClima(e.target.value as ClimaBackend)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
              >
                <option value="SOLEADO">SOLEADO</option>
                <option value="NUBLADO">NUBLADO</option>
                <option value="LLUVIOSO">LLUVIOSO</option>
                <option value="TORMENTA">TORMENTA</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Horas de lluvia (0–24 h)
              </label>
              <input
                type="number"
                min={0}
                max={24}
                step="0.5"
                disabled={
                  savingReporte || (repClima !== 'LLUVIOSO' && repClima !== 'TORMENTA')
                }
                onKeyDown={blockNegativeKey}
                value={repHorasLluvia}
                onChange={(e) => setRepHorasLluvia(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas disabled:opacity-50"
              />
              {repFieldErrors.lluvia && (
                <p className="text-[11px] text-danger-fg mt-1">{repFieldErrors.lluvia}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Cantidad de maquinaria
              </label>
              <input
                type="number"
                min={0}
                disabled={savingReporte}
                onKeyDown={blockNegativeKey}
                value={repMaquinaria}
                onChange={(e) => setRepMaquinaria(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Cantidad de equipo
              </label>
              <input
                type="number"
                min={0}
                disabled={savingReporte}
                onKeyDown={blockNegativeKey}
                value={repEquipo}
                onChange={(e) => setRepEquipo(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Cantidad de personal
              </label>
              <input
                type="number"
                min={0}
                disabled={savingReporte}
                onKeyDown={blockNegativeKey}
                value={repPersonal}
                onChange={(e) => setRepPersonal(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
            </div>
          </div>
          {repFieldErrors.recursos && (
            <p className="text-[11px] text-danger-fg">{repFieldErrors.recursos}</p>
          )}

          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Actividades realizadas en la jornada
            </label>
            <textarea
              rows={3}
              disabled={savingReporte}
              value={repActividades}
              onChange={(e) => setRepActividades(e.target.value)}
              placeholder="Describe frentes de trabajo, volúmenes y maniobras del día..."
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
          </div>

          {/* Incidente opcional */}
          <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-3">
            <label className="inline-flex items-center gap-2 font-semibold text-fg cursor-pointer">
              <input
                type="checkbox"
                checked={repHuboIncidente}
                onChange={(e) => setRepHuboIncidente(e.target.checked)}
              />
              <span>Registrar incidente de obra (semáforo CREADO / EMITIDO / ATENDIDO)</span>
            </label>

            {repHuboIncidente && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-2">
                  <input
                    type="text"
                    disabled={savingReporte}
                    value={repIncidenteSuceso}
                    onChange={(e) => setRepIncidenteSuceso(e.target.value)}
                    placeholder="Descripción del suceso o anomalía *"
                    className="w-full px-3 py-2 rounded-lg border border-line-strong bg-surface"
                  />
                  {repFieldErrors.incidente && (
                    <p className="text-[11px] text-danger-fg">{repFieldErrors.incidente}</p>
                  )}
                  <input
                    type="text"
                    disabled={savingReporte}
                    value={repIncidenteAccion}
                    onChange={(e) => setRepIncidenteAccion(e.target.value)}
                    placeholder="Acción de solución o medida inmediata (opcional)"
                    className="w-full px-3 py-2 rounded-lg border border-line-strong bg-surface"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-fg-muted mb-1">Estatus inicial</label>
                  <select
                    value={repIncidenteEstatus}
                    disabled={savingReporte}
                    onChange={(e) =>
                      setRepIncidenteEstatus(e.target.value as IncidenteEstatusBackend)
                    }
                    className="w-full px-3 py-2 rounded-lg border border-line-strong bg-surface cursor-pointer"
                  >
                    <option value="CREADO">CREADO</option>
                    <option value="EMITIDO">EMITIDO</option>
                    <option value="ATENDIDO">ATENDIDO</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-fg-soft inline-flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-accent" />
                <span>
                  Evidencia fotográfica (puedes guardar BORRADOR sin fotos; mín. 5 para
                  enviar/firmar)
                </span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  totalRepFotos >= MIN_FOTOS_REPORTE_DIARIO
                    ? 'bg-ok-bg text-ok-fg'
                    : 'bg-warn-bg text-warn-fg'
                }`}
              >
                <Camera className="w-3 h-3" />
                <span>
                  {totalRepFotos} / {MIN_FOTOS_REPORTE_DIARIO} fotos mínimas
                </span>
              </span>
            </div>

            {editingReporte &&
              editingReporte.estatus_reporte === 'BORRADOR' &&
              editingReporte.evidencias.length > 0 && (
                <div className="p-3 rounded-lg bg-canvas border border-line space-y-2">
                  <p className="text-[11px] font-semibold text-fg">
                    Fotografías ya cargadas en este borrador ({editingReporte.evidencias.length})
                  </p>
                  <ul className="space-y-1.5">
                    {editingReporte.evidencias.map((ev) => {
                      const docKey = `EVIDENCIA-${ev.id_evidencia}`;
                      const isDeleting = deletingEvidenciaId === ev.id_evidencia;
                      const fallbackFile = getFileDisplayName(
                        ev.ruta_archivo,
                        `fotografia_${ev.id_evidencia}`
                      );
                      const displayName = ev.descripcion_pie_foto || fallbackFile;
                      return (
                        <li
                          key={ev.id_evidencia}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface border border-line text-[11px]"
                        >
                          <button
                            type="button"
                            disabled={downloadingDocKey === docKey}
                            onClick={() => onDownloadEvidencia(ev.id_evidencia, fallbackFile)}
                            className="inline-flex items-center gap-1.5 text-accent hover:underline font-medium cursor-pointer min-w-0"
                          >
                            {downloadingDocKey === docKey ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : (
                              <Download className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="truncate max-w-xs">{displayName}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteEvidenciaReporte(ev.id_evidencia)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-danger-line text-danger-fg hover:bg-danger-bg text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            <span>Quitar</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

            <FileDropzone
              files={repFiles}
              onChange={setRepFiles}
              maxFiles={6}
              imagesOnly
              disabled={savingReporte}
              helperText="Evidencia fotográfica del reporte diario (JPG/PNG · máx. 25 MB c/u · hasta 6)"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={savingReporte}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
            >
              {savingReporte ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {savingReporte
                  ? 'Guardando...'
                  : editingReporte
                  ? 'Guardar cambios'
                  : 'Guardar borrador'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Historial de Reportes Diarios */}
      {reportes.length === 0 ? (
        <div className="bg-surface border border-line rounded-xl p-10 text-center text-xs text-fg-muted">
          No hay reportes diarios registrados en la página {reportesPage}.
        </div>
      ) : (
        <div className="space-y-3">
          {reportes.map((rep) => {
            const isBorrador = rep.estatus_reporte === 'BORRADOR';
            const isEnviado = rep.estatus_reporte === 'ENVIADO';
            const isBusy = busyReporteId === rep.id_reporte;

            return (
              <article
                key={rep.id_reporte}
                className="bg-surface border border-line rounded-xl p-5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-fg">
                      Reporte Diario · {rep.fecha_reporte}
                    </span>
                    <StatusBadge status={rep.estatus_reporte as BadgeVariant} />
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        rep.evidencias.length >= MIN_FOTOS_REPORTE_DIARIO
                          ? 'bg-ok-bg text-ok-fg'
                          : 'bg-warn-bg text-warn-fg'
                      }`}
                    >
                      <Camera className="w-3 h-3" />
                      <span>
                        {rep.evidencias.length} / {MIN_FOTOS_REPORTE_DIARIO} fotos mínimas
                      </span>
                    </span>
                    <span className="text-fg-muted">
                      · Clima: {rep.clima ?? 'Sin capturar'}
                      {Number(rep.horas_lluvia) > 0
                        ? ` (${rep.horas_lluvia} h lluvia)`
                        : ''}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isSupervisor && !rep.firmado && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleLoadReporteForEdit(rep)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line-strong hover:border-brand font-medium cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Editar</span>
                      </button>
                    )}
                    {isSupervisor && isBorrador && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleEnviarReporte(rep)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Enviar</span>
                      </button>
                    )}
                    {isSupervisor && isEnviado && !rep.firmado && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenFirmaReporte(rep)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-ok-solid hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Firmar reporte (SAT)</span>
                      </button>
                    )}
                    {rep.sello_digital && (
                      <span className="text-[10px] font-mono text-ok-fg bg-ok-bg px-2.5 py-1 rounded truncate max-w-52">
                        {rep.sello_digital}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 rounded-lg bg-canvas border border-line text-[11px]">
                  <div>
                    <span className="text-fg-muted block">Físico reportado</span>
                    <strong className="text-accent">
                      {rep.porcentaje_avance_reportado ?? 0}%
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted block">Financiero actual</span>
                    <strong className="text-ok-fg">
                      {Number(rep.porcentaje_financiero_actual).toFixed(1)}%
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted block">Maquinaria</span>
                    <strong>{rep.maquinaria_cantidad}</strong>
                  </div>
                  <div>
                    <span className="text-fg-muted block">Equipo</span>
                    <strong>{rep.equipo_cantidad}</strong>
                  </div>
                  <div>
                    <span className="text-fg-muted block">Personal</span>
                    <strong>{rep.personal_cantidad}</strong>
                  </div>
                </div>

                {rep.actividades_realizadas && (
                  <p className="text-fg-soft leading-relaxed">
                    <strong>Actividades:</strong> {rep.actividades_realizadas}
                  </p>
                )}

                {/* Incidentes con semáforo CREADO / EMITIDO / ATENDIDO */}
                {rep.incidentes.length > 0 && (
                  <div className="space-y-2">
                    {rep.incidentes.map((inc) => {
                      const clave = (inc.clave_estatus as IncidenteEstatusBackend) || 'CREADO';
                      const meta = INCIDENCIA_BADGE[clave] ?? INCIDENCIA_BADGE.CREADO;
                      return (
                        <div
                          key={inc.id_incidente}
                          className="p-3 rounded-lg bg-canvas border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${meta.cls}`}
                              >
                                {meta.label}
                              </span>
                              <span className="font-semibold text-fg">{inc.suceso}</span>
                            </div>
                            {inc.accion_solucion && (
                              <p className="text-[11px] text-fg-muted">
                                Acción: {inc.accion_solucion}
                              </p>
                            )}
                          </div>

                          {isOperationalRole && !isDirectivo && (
                            <select
                              aria-label={`Cambiar estatus incidente ${inc.id_incidente}`}
                              value={clave}
                              onChange={(e) =>
                                void handleUpdateIncidente(
                                  inc.id_incidente,
                                  e.target.value as IncidenteEstatusBackend
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-[11px] font-medium cursor-pointer shrink-0"
                            >
                              <option value="CREADO">CREADO</option>
                              <option value="EMITIDO">EMITIDO</option>
                              <option value="ATENDIDO">ATENDIDO</option>
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Evidencias fotográficas del reporte diario (clicables) */}
                {rep.evidencias.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-accent">
                      <Camera className="w-3.5 h-3.5" />
                      {rep.evidencias.length} fotografía(s):
                    </span>
                    {rep.evidencias.map((ev) => {
                      const docKey = `EVIDENCIA-${ev.id_evidencia}`;
                      const fallbackFile = getFileDisplayName(
                        ev.ruta_archivo,
                        `foto_${ev.id_evidencia}`
                      );
                      const label = ev.descripcion_pie_foto || fallbackFile;
                      return (
                        <button
                          key={ev.id_evidencia}
                          type="button"
                          disabled={downloadingDocKey === docKey}
                          onClick={() => onDownloadEvidencia(ev.id_evidencia, fallbackFile)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-line-strong bg-canvas hover:border-brand text-accent font-medium text-[10px] cursor-pointer disabled:opacity-50"
                        >
                          {downloadingDocKey === docKey ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Download className="w-3 h-3" />
                          )}
                          <span className="truncate max-w-44">{label}</span>
                        </button>
                      );
                    })}
                    {onNavigateSection && (
                      <button
                        type="button"
                        onClick={() => onNavigateSection('cierre')}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-fg-muted hover:text-accent hover:underline cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" />
                        <span>Ver en Documentos</span>
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-fg-muted">
        <span>
          Página {reportesPage} · {reportes.length} reporte(s) en lote (máx. {pageSize})
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={reportesPage === 1 || loading}
            onClick={onPrevPage}
            className="px-3 py-1.5 rounded-lg border border-line-strong disabled:opacity-40 cursor-pointer"
          >
            Anterior
          </button>
          <button
            type="button"
            disabled={reportes.length < pageSize || loading}
            onClick={onNextPage}
            className="px-3 py-1.5 rounded-lg border border-line-strong disabled:opacity-40 cursor-pointer"
          >
            Siguiente
          </button>
        </div>
      </div>
    </div>
  );
};
