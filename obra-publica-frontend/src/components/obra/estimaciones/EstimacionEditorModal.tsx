import React, { useMemo, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { useToast } from '../../common/ToastProvider';
import {
  estimacionesService,
  type BackendEstimacion,
} from '../../../services/estimaciones.service';
import {
  isConceptoExtraordinario,
  type BackendConceptoObra,
} from '../../../services/obras.service';
import type { BackendTipoEstimacion } from '../../../services/admin.service';
import { blockNegativeKey, formatMXN } from '../../../utils/formatters';

const TASA_IVA = 0.16;
const TASA_RETENCION_SFP = 0.005; // 0.5% vigilancia SFP (empatado con backend)
const DEFAULT_AMORTIZACION_PCT = 10;

export interface EstimacionDetalleSeed {
  id_obra_concepto: number;
  cantidad_estimada: number | string;
}

interface EstimacionEditorModalProps {
  idObra: number;
  editingEst: BackendEstimacion | null;
  initialDetalles: EstimacionDetalleSeed[];
  defaultTipoId: string;
  tiposEstimacion: BackendTipoEstimacion[];
  estimaciones: BackendEstimacion[];
  conceptosObra: BackendConceptoObra[];
  defaultAmortizacionPct?: number;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onError: (msg: string) => void;
}

/**
 * Modal para crear un borrador de estimación o corregir/subsanar una estimación rechazada.
 * Calcula en vivo el importe bruto, amortización de anticipo (editable con sugerencia %),
 * IVA 16%, retención 0.5% SFP y monto neto a pagar.
 */
export const EstimacionEditorModal: React.FC<EstimacionEditorModalProps> = ({
  idObra,
  editingEst,
  initialDetalles,
  defaultTipoId,
  tiposEstimacion,
  estimaciones,
  conceptosObra,
  defaultAmortizacionPct,
  onClose,
  onSaved,
  onError,
}) => {
  const { notifySuccess, notifyError } = useToast();

  const today = new Date().toISOString().slice(0, 10);
  const [savingEditor, setSavingEditor] = useState(false);
  const [editorForm, setEditorForm] = useState({
    id_tipo_estimacion: editingEst ? String(editingEst.id_tipo_estimacion) : defaultTipoId,
    periodo_inicio: editingEst ? editingEst.periodo_inicio : today,
    periodo_fin: editingEst ? editingEst.periodo_fin : today,
    retencion_atraso: editingEst ? String(editingEst.retencion_atraso ?? 0) : '0',
  });
  const [amortizacionManual, setAmortizacionManual] = useState<string | null>(
    editingEst ? String(editingEst.monto_amortizacion ?? 0) : null
  );
  const [conceptSearch, setConceptSearch] = useState('');
  const [selectedConceptIds, setSelectedConceptIds] = useState<number[]>(() =>
    editingEst ? initialDetalles.map((d) => d.id_obra_concepto) : []
  );
  const [cantidadesDraft, setCantidadesDraft] = useState<Record<number, string>>(() => {
    const qtyMap: Record<number, string> = {};
    if (editingEst) {
      for (const d of initialDetalles) {
        qtyMap[d.id_obra_concepto] = String(d.cantidad_estimada);
      }
    }
    return qtyMap;
  });
  const [editorFieldErrors, setEditorFieldErrors] = useState<Record<string, string>>({});

  const conceptosById = useMemo(() => {
    const map: Record<number, BackendConceptoObra> = {};
    for (const c of conceptosObra) map[c.id_obra_concepto] = c;
    return map;
  }, [conceptosObra]);

  /** Calcula el siguiente consecutivo independiente (1..n) para el tipo de estimación elegido. */
  const siguienteNumeroParaTipo = useMemo(() => {
    const selectedTipoNum = Number(editorForm.id_tipo_estimacion);
    if (!Number.isInteger(selectedTipoNum) || selectedTipoNum <= 0) return 1;
    const sameType = estimaciones.filter((e) => e.id_tipo_estimacion === selectedTipoNum);
    return Math.max(0, ...sameType.map((e) => e.numero_estimacion)) + 1;
  }, [estimaciones, editorForm.id_tipo_estimacion]);

  /**
   * Simulación financiera en vivo alineada con la fórmula del backend:
   * Subtotal = Bruto - Amortización; IVA = Subtotal * 16%; Ret. SFP = Bruto * 0.5%;
   * Neto = Subtotal + IVA - Ret. atraso - Ret. SFP.
   */
  const editorPreview = useMemo(() => {
    let importeBruto = 0;
    for (const idConc of selectedConceptIds) {
      const c = conceptosById[idConc];
      const qty = Math.max(0, Number(cantidadesDraft[idConc] ?? 0) || 0);
      if (c && qty > 0) {
        importeBruto += qty * Number(c.precio_unitario ?? 0);
      }
    }

    const defaultPct = defaultAmortizacionPct ?? DEFAULT_AMORTIZACION_PCT;
    const amortSugerida = Number(((importeBruto * defaultPct) / 100).toFixed(2));
    const amortActiva =
      amortizacionManual !== null
        ? Math.max(0, Number(amortizacionManual) || 0)
        : amortSugerida;
    const retAtraso = Math.max(0, Number(editorForm.retencion_atraso) || 0);
    const subtotal = Math.max(0, importeBruto - amortActiva);
    const iva = Number((subtotal * TASA_IVA).toFixed(2));
    const retSfp = Number((importeBruto * TASA_RETENCION_SFP).toFixed(2));
    const montoNeto = Math.max(
      0,
      Number((subtotal + iva - retAtraso - retSfp).toFixed(2))
    );

    return {
      importeBruto,
      defaultPct,
      amortSugerida,
      amortActiva,
      subtotal,
      iva,
      retAtraso,
      retSfp,
      montoNeto,
    };
  }, [
    selectedConceptIds,
    conceptosById,
    cantidadesDraft,
    defaultAmortizacionPct,
    amortizacionManual,
    editorForm.retencion_atraso,
  ]);

  const selectedTipoClave = useMemo(() => {
    const tipoIdNum = Number(editorForm.id_tipo_estimacion);
    const match = tiposEstimacion.find((t) => t.id_tipo_estimacion === tipoIdNum);
    return (match?.clave ?? '').trim().toUpperCase();
  }, [tiposEstimacion, editorForm.id_tipo_estimacion]);

  const conceptosElegiblesPorTipo = useMemo(() => {
    if (selectedTipoClave === 'EXTRAORDINARIA' || selectedTipoClave === 'EXTRAORDINARIO') {
      return conceptosObra.filter((c) => isConceptoExtraordinario(c));
    }
    if (selectedTipoClave === 'CANTIDADES_ADICIONALES') {
      return conceptosObra.filter(
        (c) => !isConceptoExtraordinario(c) && Number(c.cantidad_adicional_autorizada ?? 0) > 0
      );
    }
    if (selectedTipoClave === 'ORDINARIA' || selectedTipoClave === 'ORDINARIO') {
      return conceptosObra.filter((c) => !isConceptoExtraordinario(c));
    }
    return conceptosObra;
  }, [conceptosObra, selectedTipoClave]);

  const filteredConceptosCatalog = useMemo(() => {
    const q = conceptSearch.trim().toLowerCase();
    if (!q) return conceptosElegiblesPorTipo;
    return conceptosElegiblesPorTipo.filter(
      (c) =>
        c.clave_concepto.toLowerCase().includes(q) ||
        c.descripcion.toLowerCase().includes(q) ||
        c.partida.toLowerCase().includes(q)
    );
  }, [conceptosElegiblesPorTipo, conceptSearch]);

  const toggleConceptSelection = (idConcepto: number) => {
    setSelectedConceptIds((prev) =>
      prev.includes(idConcepto)
        ? prev.filter((id) => id !== idConcepto)
        : [...prev, idConcepto]
    );
  };

  /** Valida fechas, conceptos con volumen > 0 y persiste borrador o corrección en FastAPI. */
  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();

    const detallesPayload = selectedConceptIds
      .map((idConc) => ({
        id_obra_concepto: idConc,
        cantidad_estimada: Number(cantidadesDraft[idConc] ?? 0),
      }))
      .filter((d) => !Number.isNaN(d.cantidad_estimada) && d.cantidad_estimada > 0);

    const errs: Record<string, string> = {};
    if (!editingEst && !editorForm.id_tipo_estimacion) {
      errs.id_tipo_estimacion = 'Selecciona el tipo de estimación.';
    }
    if (!editorForm.periodo_inicio) {
      errs.periodo_inicio = 'Captura la fecha de inicio.';
    }
    if (!editorForm.periodo_fin) {
      errs.periodo_fin = 'Captura la fecha de fin.';
    } else if (editorForm.periodo_inicio && editorForm.periodo_fin < editorForm.periodo_inicio) {
      errs.periodo_fin = 'La fecha de fin no puede ser anterior al inicio.';
    }
    const retAtrasoNum = Number(editorForm.retencion_atraso || 0);
    if (Number.isNaN(retAtrasoNum) || retAtrasoNum < 0) {
      errs.retencion_atraso = 'La retención por atraso debe ser mayor o igual a $0.00.';
    }
    if (detallesPayload.length === 0) {
      errs.conceptos =
        'Selecciona al menos un concepto y captura una cantidad mayor a 0 en "De esta estimación".';
    }
    setEditorFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingEditor(true);
    const opName = editingEst ? 'Corregir estimación' : 'Crear borrador de estimación';
    try {
      let msg: string;
      if (editingEst) {
        await estimacionesService.corregirEstimacion(editingEst.id_estimacion, {
          periodo_inicio: editorForm.periodo_inicio,
          periodo_fin: editorForm.periodo_fin,
          monto_amortizacion: editorPreview.amortActiva,
          retencion_atraso: editorPreview.retAtraso,
          detalles: detallesPayload,
        });
        msg = `Estimación #${editingEst.numero_estimacion} actualizada correctamente (lista para envío a revisión).`;
      } else {
        const created = await estimacionesService.createBorrador({
          id_obra: idObra,
          id_tipo_estimacion: Number(editorForm.id_tipo_estimacion),
          numero_estimacion: siguienteNumeroParaTipo,
          periodo_inicio: editorForm.periodo_inicio,
          periodo_fin: editorForm.periodo_fin,
          monto_amortizacion: editorPreview.amortActiva,
          retencion_atraso: editorPreview.retAtraso,
          detalles: detallesPayload,
        });
        msg = `Borrador de Estimación #${created.numero_estimacion} guardado correctamente.`;
      }

      notifySuccess(opName, msg);
      await onSaved(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la estimación en el servidor.';
      onError(msg);
      notifyError(opName, msg);
    } finally {
      setSavingEditor(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !savingEditor && onClose()}
    >
      <form
        onSubmit={(e) => void handleSaveEditor(e)}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-line rounded-xl max-w-4xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
          <div>
            <h3 className="text-sm font-semibold text-fg">
              {editingEst
                ? `Corregir / Subsanar Estimación #${editingEst.numero_estimacion}`
                : `Nuevo Borrador · Estimación #${siguienteNumeroParaTipo}`}
            </h3>
            <p className="text-[11px] text-fg-muted mt-0.5">
              Busca y selecciona los conceptos de obra capturando únicamente la cantidad
              &quot;De esta estimación&quot;. Guardado manual como BORRADOR.
            </p>
          </div>
          <button
            type="button"
            disabled={savingEditor}
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 text-fg-muted hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className={`grid grid-cols-1 gap-3 ${
            editingEst ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
          }`}
        >
          {!editingEst && (
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Tipo de estimación *
              </label>
              <select
                value={editorForm.id_tipo_estimacion}
                disabled={savingEditor}
                onChange={(e) => {
                  setEditorForm({ ...editorForm, id_tipo_estimacion: e.target.value });
                  setSelectedConceptIds([]);
                  setCantidadesDraft({});
                  setEditorFieldErrors((p) => ({
                    ...p,
                    id_tipo_estimacion: '',
                    conceptos: '',
                  }));
                }}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
              >
                <option value="">Selecciona tipo</option>
                {tiposEstimacion.map((t) => (
                  <option key={t.id_tipo_estimacion} value={String(t.id_tipo_estimacion)}>
                    {t.nombre}
                  </option>
                ))}
              </select>
              {editorFieldErrors.id_tipo_estimacion && (
                <p className="text-[11px] text-danger-fg mt-1">
                  {editorFieldErrors.id_tipo_estimacion}
                </p>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Periodo inicio *
            </label>
            <input
              type="date"
              disabled={savingEditor}
              value={editorForm.periodo_inicio}
              onChange={(e) => {
                setEditorForm({ ...editorForm, periodo_inicio: e.target.value });
                setEditorFieldErrors((p) => ({ ...p, periodo_inicio: '', periodo_fin: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {editorFieldErrors.periodo_inicio && (
              <p className="text-[11px] text-danger-fg mt-1">
                {editorFieldErrors.periodo_inicio}
              </p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Periodo fin *
            </label>
            <input
              type="date"
              disabled={savingEditor}
              value={editorForm.periodo_fin}
              onChange={(e) => {
                setEditorForm({ ...editorForm, periodo_fin: e.target.value });
                setEditorFieldErrors((p) => ({ ...p, periodo_fin: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {editorFieldErrors.periodo_fin && (
              <p className="text-[11px] text-danger-fg mt-1">
                {editorFieldErrors.periodo_fin}
              </p>
            )}
          </div>
        </div>

        {/* Amortización editable y Retención por atraso */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-canvas border border-line">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-fg-soft">
                Amortización anticipo MXN (default {editorPreview.defaultPct}%)
              </label>
              {amortizacionManual !== null && (
                <button
                  type="button"
                  onClick={() => setAmortizacionManual(null)}
                  className="text-[10px] text-accent hover:underline cursor-pointer"
                >
                  Usar {editorPreview.defaultPct}%
                </button>
              )}
            </div>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={savingEditor}
              onKeyDown={blockNegativeKey}
              value={
                amortizacionManual !== null
                  ? amortizacionManual
                  : editorPreview.amortSugerida.toFixed(2)
              }
              onChange={(e) => setAmortizacionManual(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-surface"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Retención por atraso MXN
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={savingEditor}
              onKeyDown={blockNegativeKey}
              value={editorForm.retencion_atraso}
              onChange={(e) => {
                setEditorForm({ ...editorForm, retencion_atraso: e.target.value });
                setEditorFieldErrors((p) => ({ ...p, retencion_atraso: '' }));
              }}
              placeholder="0.00"
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-surface"
            />
            {editorFieldErrors.retencion_atraso && (
              <p className="text-[11px] text-danger-fg mt-1">
                {editorFieldErrors.retencion_atraso}
              </p>
            )}
          </div>
        </div>

        {/* Buscador + selector de conceptos */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative max-w-md flex-1">
              <Search className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={conceptSearch}
                onChange={(e) => setConceptSearch(e.target.value)}
                placeholder="Buscar concepto por clave, descripción o partida..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
            </div>
            <span className="px-2.5 py-1 rounded-md bg-info-bg text-info-fg text-[10px] font-semibold">
              {selectedTipoClave === 'EXTRAORDINARIA' || selectedTipoClave === 'EXTRAORDINARIO'
                ? 'Solo conceptos extraordinarios (APU)'
                : selectedTipoClave === 'CANTIDADES_ADICIONALES'
                  ? 'Solo conceptos con cantidades adicionales autorizadas'
                  : 'Solo conceptos ordinarios'}
            </span>
          </div>

          <div className="border border-line rounded-xl overflow-hidden max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="sticky top-0 bg-canvas border-b border-line text-[10px] uppercase text-fg-muted">
                <tr>
                  <th className="py-2 px-3 w-10" />
                  <th className="py-2 px-2">Clave / Concepto</th>
                  <th className="py-2 px-2 text-right">
                    {selectedTipoClave === 'CANTIDADES_ADICIONALES' ? 'Adic. Aut.' : 'Presup.'}
                  </th>
                  <th className="py-2 px-2 text-right">P.U.</th>
                  <th className="py-2 px-3 text-right text-accent w-36">
                    De esta estimación *
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredConceptosCatalog.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 px-4 text-center text-fg-muted">
                      {selectedTipoClave === 'EXTRAORDINARIA' || selectedTipoClave === 'EXTRAORDINARIO'
                        ? 'No hay conceptos extraordinarios (APU) registrados en esta obra.'
                        : selectedTipoClave === 'CANTIDADES_ADICIONALES'
                          ? 'No hay conceptos con cantidades adicionales autorizadas por el Residente en esta obra.'
                          : 'No hay conceptos ordinarios que coincidan con la búsqueda.'}
                    </td>
                  </tr>
                ) : (
                  filteredConceptosCatalog.map((c) => {
                  const checked = selectedConceptIds.includes(c.id_obra_concepto);
                  const maxVol =
                    selectedTipoClave === 'CANTIDADES_ADICIONALES'
                      ? Number(c.cantidad_adicional_autorizada)
                      : selectedTipoClave === 'ORDINARIA' || selectedTipoClave === 'ORDINARIO'
                        ? Number(c.cantidad_presupuestada)
                        : Number(c.cantidad_presupuestada) +
                          Number(c.cantidad_adicional_autorizada);
                  return (
                    <tr
                      key={c.id_obra_concepto}
                      className={checked ? 'bg-info-bg/30' : 'hover:bg-subtle/40'}
                    >
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleConceptSelection(c.id_obra_concepto)}
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <span className="font-mono font-semibold text-accent mr-1.5">
                          {c.clave_concepto}
                        </span>
                        <span className="text-fg">{c.descripcion}</span>
                      </td>
                      <td className="py-2 px-2 text-right text-fg-muted whitespace-nowrap">
                        {maxVol.toLocaleString('es-MX')}
                      </td>
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        {formatMXN(c.precio_unitario)}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={!checked || savingEditor}
                          onKeyDown={blockNegativeKey}
                          value={cantidadesDraft[c.id_obra_concepto] ?? ''}
                          onChange={(e) =>
                            setCantidadesDraft((prev) => ({
                              ...prev,
                              [c.id_obra_concepto]: e.target.value,
                            }))
                          }
                          placeholder="0.00"
                          className="w-28 px-2 py-1 rounded border border-line-strong bg-surface text-right disabled:opacity-40"
                        />
                      </td>
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>
          {editorFieldErrors.conceptos && (
            <p className="text-[11px] text-danger-fg">{editorFieldErrors.conceptos}</p>
          )}
        </div>

        {/* Vista previa de totales */}
        <div className="p-3.5 rounded-xl bg-canvas border border-line grid grid-cols-2 sm:grid-cols-5 gap-3 text-[11px]">
          <div>
            <span className="text-fg-muted block">Importe Bruto</span>
            <strong className="text-fg">{formatMXN(editorPreview.importeBruto)}</strong>
          </div>
          <div>
            <span className="text-fg-muted block">Amortización</span>
            <strong className="text-warn-fg">
              -{formatMXN(editorPreview.amortActiva)}
            </strong>
          </div>
          <div>
            <span className="text-fg-muted block">IVA 16%</span>
            <strong className="text-fg">+{formatMXN(editorPreview.iva)}</strong>
          </div>
          <div>
            <span className="text-fg-muted block">Retención 0.5% SFP</span>
            <strong className="text-danger-fg">-{formatMXN(editorPreview.retSfp)}</strong>
          </div>
          <div>
            <span className="text-fg-muted block">Total Neto Estimado</span>
            <strong className="text-ok-fg text-xs">
              {formatMXN(editorPreview.montoNeto)}
            </strong>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            disabled={savingEditor}
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-line-strong cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={savingEditor}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {savingEditor && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>
              {editingEst ? 'Guardar correcciones' : 'Guardar borrador'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
