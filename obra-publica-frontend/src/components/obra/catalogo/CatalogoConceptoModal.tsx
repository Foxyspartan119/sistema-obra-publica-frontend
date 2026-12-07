import React, { useEffect, useState } from 'react';
import { BookMarked, Loader2, X } from 'lucide-react';
import {
  obrasService,
  type BackendConceptoMaestro,
  type BackendConceptoObra,
} from '../../../services/obras.service';
import type { BackendUnidadMedida } from '../../../services/admin.service';
import { blockNegativeKey } from '../../../utils/formatters';
import { useToast } from '../../common/ToastProvider';

interface CatalogoConceptoModalProps {
  open: boolean;
  idObraNum: number | null;
  editingConcept: BackendConceptoObra | null;
  catalogoMaestro: BackendConceptoMaestro[];
  unidades: BackendUnidadMedida[];
  defaultFechaInicio?: string;
  defaultFechaFin?: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

/**
 * Modal de alta y edición de conceptos ordinarios de obra.
 * Permite precargar plantillas desde el Catálogo Maestro institucional y envía
 * POST /obras/{id}/catalogo o PATCH /conceptos/{id_obra_concepto}.
 */
export const CatalogoConceptoModal: React.FC<CatalogoConceptoModalProps> = ({
  open,
  idObraNum,
  editingConcept,
  catalogoMaestro,
  unidades,
  defaultFechaInicio = '',
  defaultFechaFin = '',
  onClose,
  onSaved,
  onError,
}) => {
  const { notifySuccess, notifyError } = useToast();
  const [selectedMaestroId, setSelectedMaestroId] = useState('');
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    partida: 'GENERAL',
    subpartida: 'GENERAL',
    clave_concepto: '',
    descripcion: '',
    id_unidad: '',
    cantidad_presupuestada: '',
    precio_unitario: '',
    fecha_inicio_programada: '',
    fecha_fin_programada: '',
  });

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    if (editingConcept) {
      setSelectedMaestroId(String(editingConcept.id_concepto_maestro));
      setForm({
        partida: editingConcept.partida,
        subpartida: editingConcept.subpartida,
        clave_concepto: editingConcept.clave_concepto,
        descripcion: editingConcept.descripcion,
        id_unidad: String(editingConcept.id_unidad),
        cantidad_presupuestada: String(editingConcept.cantidad_presupuestada),
        precio_unitario: String(editingConcept.precio_unitario),
        fecha_inicio_programada: editingConcept.fecha_inicio_programada ?? '',
        fecha_fin_programada: editingConcept.fecha_fin_programada ?? '',
      });
    } else {
      setSelectedMaestroId('');
      setForm({
        partida: 'GENERAL',
        subpartida: 'GENERAL',
        clave_concepto: '',
        descripcion: '',
        id_unidad: unidades[0] ? String(unidades[0].id_unidad) : '',
        cantidad_presupuestada: '',
        precio_unitario: '',
        fecha_inicio_programada: defaultFechaInicio,
        fecha_fin_programada: defaultFechaFin,
      });
    }
  }, [open, editingConcept, unidades, defaultFechaInicio, defaultFechaFin]);

  if (!open) return null;

  const handleSelectMaestroTemplate = (idStr: string) => {
    setSelectedMaestroId(idStr);
    const tpl = catalogoMaestro.find((m) => String(m.id_concepto_maestro) === idStr);
    if (!tpl) return;
    setForm((prev) => ({
      ...prev,
      partida: tpl.partida,
      subpartida: tpl.subpartida,
      clave_concepto: tpl.clave_concepto,
      descripcion: tpl.descripcion,
      id_unidad: String(tpl.id_unidad),
      precio_unitario:
        tpl.precio_referencia !== null && tpl.precio_referencia !== undefined
          ? String(tpl.precio_referencia)
          : prev.precio_unitario,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idObraNum) {
      onError('Selecciona una obra válida antes de guardar conceptos.');
      return;
    }

    const claveNorm = form.clave_concepto.trim().toUpperCase();
    const cantidad = Number(form.cantidad_presupuestada);
    const pu = Number(form.precio_unitario);
    const idUnidadNum = Number(form.id_unidad);

    const errs: Record<string, string> = {};
    if (!form.partida.trim()) errs.partida = 'Captura la partida.';
    if (!form.subpartida.trim()) errs.subpartida = 'Captura la subpartida.';
    if (!claveNorm) errs.clave_concepto = 'Captura la clave del concepto.';
    if (!form.descripcion.trim()) errs.descripcion = 'La descripción es obligatoria.';
    if (!Number.isInteger(idUnidadNum) || idUnidadNum <= 0) {
      errs.id_unidad = 'Selecciona una unidad de medida válida.';
    }
    if (form.cantidad_presupuestada === '' || Number.isNaN(cantidad) || cantidad < 0) {
      errs.cantidad_presupuestada = 'Captura una cantidad válida (≥ 0).';
    }
    if (form.precio_unitario === '' || Number.isNaN(pu) || pu <= 0) {
      errs.precio_unitario = 'El precio unitario debe ser mayor a $0.';
    }
    if (
      form.fecha_inicio_programada &&
      form.fecha_fin_programada &&
      form.fecha_fin_programada < form.fecha_inicio_programada
    ) {
      errs.fecha_fin_programada =
        'La fecha fin no puede ser anterior a la fecha inicio programada.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    const opName = editingConcept
      ? 'Actualizar concepto de catálogo'
      : 'Agregar concepto de catálogo';
    try {
      let msg: string;
      if (editingConcept) {
        await obrasService.updateConceptoObra(editingConcept.id_obra_concepto, {
          id_unidad: idUnidadNum,
          partida: form.partida.trim() || 'GENERAL',
          subpartida: form.subpartida.trim() || 'GENERAL',
          clave_concepto: claveNorm,
          descripcion: form.descripcion.trim(),
          cantidad_presupuestada: cantidad,
          precio_unitario: pu,
          fecha_inicio_programada: form.fecha_inicio_programada || null,
          fecha_fin_programada: form.fecha_fin_programada || null,
        });
        msg = `Concepto ${claveNorm} actualizado correctamente.`;
      } else {
        await obrasService.cargarCatalogoObra(idObraNum, [
          {
            id_obra: idObraNum,
            id_concepto_maestro: selectedMaestroId ? Number(selectedMaestroId) : null,
            id_unidad: idUnidadNum,
            partida: form.partida.trim() || 'GENERAL',
            subpartida: form.subpartida.trim() || 'GENERAL',
            clave_concepto: claveNorm,
            descripcion: form.descripcion.trim(),
            cantidad_presupuestada: cantidad,
            precio_unitario: pu,
            fecha_inicio_programada: form.fecha_inicio_programada || null,
            fecha_fin_programada: form.fecha_fin_programada || null,
          },
        ]);
        msg = `Concepto ordinario ${claveNorm} agregado al catálogo de la obra.`;
      }

      notifySuccess(opName, msg);
      onSaved(msg);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el concepto en el servidor.';
      onError(msg);
      notifyError(opName, msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !saving && onClose()}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-line rounded-xl max-w-2xl w-full p-5 space-y-3.5 shadow-2xl max-h-[92vh] overflow-y-auto text-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-fg">
              {editingConcept
                ? `Editar concepto ${editingConcept.clave_concepto}`
                : 'Agregar concepto al catálogo de obra'}
            </h3>
            <p className="text-[11px] text-fg-muted mt-0.5">
              {editingConcept
                ? 'Actualiza fechas programadas, cantidad o precio unitario previos al congelamiento de línea base.'
                : 'Vincula un concepto desde el Catálogo Maestro institucional o captura uno nuevo.'}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1 text-fg-muted hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!editingConcept && catalogoMaestro.length > 0 && (
          <div className="p-3 rounded-lg bg-info-bg/40 border border-brand/30 space-y-1.5">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-accent">
              <BookMarked className="w-3.5 h-3.5" />
              <span>Seleccionar desde Catálogo Maestro institucional</span>
            </label>
            <select
              value={selectedMaestroId}
              onChange={(e) => handleSelectMaestroTemplate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-line-strong bg-surface cursor-pointer"
            >
              <option value="">— Captura manual o elige concepto maestro —</option>
              {catalogoMaestro.map((m) => (
                <option key={m.id_concepto_maestro} value={String(m.id_concepto_maestro)}>
                  {m.clave_concepto} · {m.descripcion.slice(0, 75)} ({m.unidad})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] text-fg-muted mb-1">Partida *</label>
            <input
              type="text"
              disabled={saving}
              value={form.partida}
              onChange={(e) => {
                setForm({ ...form, partida: e.target.value });
                setFieldErrors((p) => ({ ...p, partida: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {fieldErrors.partida && (
              <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.partida}</p>
            )}
          </div>
          <div>
            <label className="block text-[10px] text-fg-muted mb-1">Subpartida *</label>
            <input
              type="text"
              disabled={saving}
              value={form.subpartida}
              onChange={(e) => {
                setForm({ ...form, subpartida: e.target.value });
                setFieldErrors((p) => ({ ...p, subpartida: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {fieldErrors.subpartida && (
              <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.subpartida}</p>
            )}
          </div>
          <div>
            <label className="block text-[10px] text-fg-muted mb-1">Clave *</label>
            <input
              type="text"
              disabled={saving}
              placeholder="Ej. E01-010"
              value={form.clave_concepto}
              onChange={(e) => {
                setForm({ ...form, clave_concepto: e.target.value });
                setFieldErrors((p) => ({ ...p, clave_concepto: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas font-mono uppercase"
            />
            {fieldErrors.clave_concepto && (
              <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.clave_concepto}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-[10px] text-fg-muted mb-1">Descripción *</label>
          <textarea
            rows={2}
            disabled={saving}
            value={form.descripcion}
            onChange={(e) => {
              setForm({ ...form, descripcion: e.target.value });
              setFieldErrors((p) => ({ ...p, descripcion: '' }));
            }}
            className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
          />
          {fieldErrors.descripcion && (
            <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.descripcion}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] text-fg-muted mb-1">Unidad *</label>
            <select
              value={form.id_unidad}
              disabled={saving}
              onChange={(e) => {
                setForm({ ...form, id_unidad: e.target.value });
                setFieldErrors((p) => ({ ...p, id_unidad: '' }));
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
            >
              <option value="">Selecciona unidad</option>
              {unidades.map((u) => (
                <option key={u.id_unidad} value={String(u.id_unidad)}>
                  {u.clave} · {u.nombre}
                </option>
              ))}
            </select>
            {fieldErrors.id_unidad && (
              <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.id_unidad}</p>
            )}
          </div>
          <div>
            <label className="block text-[10px] text-fg-muted mb-1">Cantidad *</label>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={saving}
              value={form.cantidad_presupuestada}
              onKeyDown={blockNegativeKey}
              onChange={(e) => {
                setForm({ ...form, cantidad_presupuestada: e.target.value });
                setFieldErrors((p) => ({ ...p, cantidad_presupuestada: '' }));
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {fieldErrors.cantidad_presupuestada && (
              <p className="text-[11px] text-danger-fg mt-1">
                {fieldErrors.cantidad_presupuestada}
              </p>
            )}
          </div>
          <div>
            <label className="block text-[10px] text-fg-muted mb-1">Precio Unitario MXN *</label>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={saving}
              value={form.precio_unitario}
              onKeyDown={blockNegativeKey}
              onChange={(e) => {
                setForm({ ...form, precio_unitario: e.target.value });
                setFieldErrors((p) => ({ ...p, precio_unitario: '' }));
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {fieldErrors.precio_unitario && (
              <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.precio_unitario}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-info-bg/30 border border-info-line">
          <div>
            <label className="block text-[10px] font-semibold text-fg-soft mb-1">
              Fecha inicio programada
            </label>
            <input
              type="date"
              disabled={saving}
              value={form.fecha_inicio_programada}
              onChange={(e) => {
                setForm({ ...form, fecha_inicio_programada: e.target.value });
                setFieldErrors((p) => ({ ...p, fecha_fin_programada: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-surface"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-fg-soft mb-1">
              Fecha fin programada
            </label>
            <input
              type="date"
              disabled={saving}
              value={form.fecha_fin_programada}
              onChange={(e) => {
                setForm({ ...form, fecha_fin_programada: e.target.value });
                setFieldErrors((p) => ({ ...p, fecha_fin_programada: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-surface"
            />
            {fieldErrors.fecha_fin_programada && (
              <p className="text-[11px] text-danger-fg mt-1">
                {fieldErrors.fecha_fin_programada}
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded-lg border border-line-strong cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{editingConcept ? 'Guardar cambios' : 'Guardar concepto'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
