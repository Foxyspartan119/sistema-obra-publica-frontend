import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { obrasService } from '../../../services/obras.service';
import type { BackendUnidadMedida } from '../../../services/admin.service';
import { blockNegativeKey, formatMXN } from '../../../utils/formatters';
import { FileDropzone } from '../../common/FileDropzone';
import { SatFirmaModal, type SatFirmaPayload } from '../../common/SatFirmaModal';
import { useToast } from '../../common/ToastProvider';

interface CatalogoExtraordinarioModalProps {
  open: boolean;
  idObraNum: number | null;
  obraNombre: string;
  unidades: BackendUnidadMedida[];
  defaultFechaInicio?: string;
  defaultFechaFin?: string;
  onClose: () => void;
  onCreated: (message: string) => void;
}

/**
 * Flujo de dos pasos para inyectar un concepto extraordinario (exclusivo Residente, RF-RES-04):
 * 1) Captura de datos técnicos y dictamen APU obligatorio en PDF.
 * 2) Confirmación criptográfica con credenciales SAT vía POST /conceptos/extraordinarios/upload.
 */
export const CatalogoExtraordinarioModal: React.FC<CatalogoExtraordinarioModalProps> = ({
  open,
  idObraNum,
  obraNombre,
  unidades,
  defaultFechaInicio = '',
  defaultFechaFin = '',
  onClose,
  onCreated,
}) => {
  const { notifySuccess, notifyError } = useToast();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [apuFiles, setApuFiles] = useState<File[]>([]);
  const [confirmSign, setConfirmSign] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    partida: 'EXTRAORDINARIOS',
    subpartida: 'EXTRAORDINARIOS',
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
    setApuFiles([]);
    setConfirmSign(false);
    setForm({
      partida: 'EXTRAORDINARIOS',
      subpartida: 'EXTRAORDINARIOS',
      clave_concepto: '',
      descripcion: '',
      id_unidad: unidades[0] ? String(unidades[0].id_unidad) : '',
      cantidad_presupuestada: '',
      precio_unitario: '',
      fecha_inicio_programada: defaultFechaInicio,
      fecha_fin_programada: defaultFechaFin,
    });
  }, [open, unidades, defaultFechaInicio, defaultFechaFin]);

  if (!open) return null;

  const handleRequestSign = (e: React.FormEvent) => {
    e.preventDefault();

    const claveNorm = form.clave_concepto.trim().toUpperCase();
    const cantidad = Number(form.cantidad_presupuestada);
    const pu = Number(form.precio_unitario);
    const idUnidadNum = Number(form.id_unidad);

    const errs: Record<string, string> = {};
    if (!claveNorm) errs.clave_concepto = 'Captura la clave del concepto extraordinario.';
    if (!form.descripcion.trim()) errs.descripcion = 'La descripción es obligatoria.';
    if (!Number.isInteger(idUnidadNum) || idUnidadNum <= 0) {
      errs.id_unidad = 'Selecciona una unidad de medida válida.';
    }
    if (form.cantidad_presupuestada === '' || Number.isNaN(cantidad) || cantidad <= 0) {
      errs.cantidad_presupuestada = 'La cantidad debe ser mayor a 0.';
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
    if (apuFiles.length === 0 || !apuFiles[0].name.toLowerCase().endsWith('.pdf')) {
      errs.apu = 'Evidencia requerida: adjunta el dictamen técnico APU en PDF.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setConfirmSign(true);
  };

  const handleConfirmSign = async (payload: SatFirmaPayload) => {
    if (!idObraNum || !apuFiles[0]) {
      throw new Error('Selecciona una obra válida y adjunta el dictamen técnico en PDF.');
    }

    setSaving(true);
    const opName = 'Inyectar concepto extraordinario';
    try {
      const formData = new FormData();
      formData.append('id_obra', String(idObraNum));
      formData.append('id_unidad', form.id_unidad);
      formData.append('clave_concepto', form.clave_concepto.trim().toUpperCase());
      formData.append('descripcion', form.descripcion.trim());
      formData.append('cantidad_presupuestada', form.cantidad_presupuestada);
      formData.append('precio_unitario', form.precio_unitario);
      formData.append('correo_confirmacion', payload.correo_confirmacion);
      formData.append('password_confirmacion', payload.password_confirmacion);
      formData.append('archivo_dictamen', apuFiles[0]);
      formData.append('partida', form.partida.trim() || 'EXTRAORDINARIOS');
      formData.append('subpartida', form.subpartida.trim() || 'EXTRAORDINARIOS');
      if (form.fecha_inicio_programada) {
        formData.append('fecha_inicio_programada', form.fecha_inicio_programada);
      }
      if (form.fecha_fin_programada) {
        formData.append('fecha_fin_programada', form.fecha_fin_programada);
      }

      const created = await obrasService.createConceptoExtraordinarioUpload(formData);
      setConfirmSign(false);
      const msg = `Concepto extraordinario ${created.clave_concepto} inyectado con dictamen PDF y firma SAT.`;
      notifySuccess(opName, msg);
      onCreated(msg);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo autorizar e inyectar el concepto extraordinario.';
      notifyError(opName, msg);
      throw err;
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        onClick={() => !saving && onClose()}
      >
        <form
          onSubmit={handleRequestSign}
          onClick={(e) => e.stopPropagation()}
          className="bg-surface border border-line rounded-xl max-w-2xl w-full p-5 space-y-3.5 shadow-2xl max-h-[92vh] overflow-y-auto text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-fg">
                Inyectar Concepto Extraordinario
              </h3>
              <p className="text-[11px] text-fg-muted mt-0.5">
                Adjunta el dictamen técnico APU en PDF y valida con la firma electrónica SAT del
                Residente de Obra.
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Partida (ej. EXTRAORDINARIOS)"
              value={form.partida}
              onChange={(e) => setForm({ ...form, partida: e.target.value })}
              className="px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            <input
              type="text"
              placeholder="Subpartida"
              value={form.subpartida}
              onChange={(e) => setForm({ ...form, subpartida: e.target.value })}
              className="px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            <div>
              <input
                type="text"
                placeholder="Clave (ej. EXT-001) *"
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
            <input
              type="text"
              placeholder="Descripción del concepto extraordinario *"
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
              <select
                value={form.id_unidad}
                onChange={(e) => {
                  setForm({ ...form, id_unidad: e.target.value });
                  setFieldErrors((p) => ({ ...p, id_unidad: '' }));
                }}
                className="w-full px-2.5 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
              >
                <option value="">Unidad *</option>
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
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="Cantidad *"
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
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="Precio Unitario MXN *"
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

          <div>
            <FileDropzone
              files={apuFiles}
              onChange={(f) => {
                setApuFiles(f);
                setFieldErrors((p) => ({ ...p, apu: '' }));
              }}
              maxFiles={1}
              accept=".pdf"
              helperText="Adjunta el dictamen técnico y APU autorizado (PDF, máx. 25 MB) *"
            />
            {fieldErrors.apu && (
              <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.apu}</p>
            )}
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
              className="px-3.5 py-1.5 text-xs rounded-lg bg-brand text-white font-semibold cursor-pointer"
            >
              Continuar a firma SAT
            </button>
          </div>
        </form>
      </div>

      <SatFirmaModal
        open={confirmSign}
        title="Firmar inyección de concepto extraordinario"
        description={`Autoriza con tus credenciales SAT la incorporación del concepto extraordinario ${form.clave_concepto.toUpperCase()} con dictamen APU adjunto.`}
        summaryItems={[
          { label: 'Obra', value: obraNombre },
          { label: 'Clave concepto', value: form.clave_concepto.trim().toUpperCase() || '—' },
          {
            label: 'Importe estimado',
            value: formatMXN(
              (Number(form.cantidad_presupuestada) || 0) * (Number(form.precio_unitario) || 0)
            ),
          },
          { label: 'Dictamen APU', value: apuFiles[0]?.name ?? 'PDF adjunto' },
        ]}
        confirmLabel="Autorizar y firmar"
        onCancel={() => !saving && setConfirmSign(false)}
        onSign={handleConfirmSign}
      />
    </>
  );
};
