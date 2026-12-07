import React, { useState } from 'react';
import { Loader2, Shield, ShieldAlert, X } from 'lucide-react';
import { useObra } from '../../../context/ObraContext';
import type { PolizaFianza, TipoPolizaFianza } from '../../../types/obra.types';
import { FileDropzone } from '../../common/FileDropzone';
import { useToast } from '../../common/ToastProvider';

export type PolizaModalMode =
  | { kind: 'create'; presetTipo: TipoPolizaFianza }
  | { kind: 'edit'; poliza: PolizaFianza };

interface PolizaModalProps {
  mode: PolizaModalMode;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

/**
 * Modal de alta y edición de pólizas de fianza (ANTICIPO, CUMPLIMIENTO, VICIOS_OCULTOS).
 * Precarga automáticamente montos sugeridos (anticipo o 10% del contrato) al crear una póliza.
 */
export const PolizaModal: React.FC<PolizaModalProps> = ({ mode, onClose, onSaved }) => {
  const { notifySuccess, notifyError } = useToast();
  const {
    selectedObra,
    selectedObraMontoContrato,
    selectedContrato,
    savePolizaForSelectedObra,
  } = useObra();

  const editingPoliza = mode.kind === 'edit' ? mode.poliza : null;

  const [savingPoliza, setSavingPoliza] = useState(false);
  const [polizaError, setPolizaError] = useState<string | null>(null);
  const [polizaFieldErrors, setPolizaFieldErrors] = useState<Record<string, string>>({});
  const [polizaFiles, setPolizaFiles] = useState<File[]>([]);

  const [polizaForm, setPolizaForm] = useState<{
    tipo: TipoPolizaFianza;
    numero_poliza: string;
    afianzadora: string;
    monto_asegurado: string;
    fecha_emision: string;
    fecha_vencimiento: string;
    estatus: 'VIGENTE' | 'POR_VENCER' | 'VENCIDA';
  }>(() => {
    if (mode.kind === 'edit') {
      const pol = mode.poliza;
      return {
        tipo: pol.tipo,
        numero_poliza: pol.numero_poliza,
        afianzadora: pol.afianzadora,
        monto_asegurado: String(pol.monto_asegurado),
        fecha_emision: pol.fecha_emision,
        fecha_vencimiento: pol.fecha_vencimiento,
        estatus: pol.estatus,
      };
    }

    const presetTipo = mode.presetTipo;
    const suggestedMonto =
      presetTipo === 'ANTICIPO'
        ? selectedContrato?.monto_anticipo ?? Math.round(selectedObraMontoContrato * 0.3)
        : Math.round((selectedContrato?.monto_contrato ?? selectedObraMontoContrato) * 0.1);

    return {
      tipo: presetTipo,
      numero_poliza: '',
      afianzadora: '',
      monto_asegurado: String(suggestedMonto),
      fecha_emision: selectedObra.fechaInicio ?? '2024-05-03',
      fecha_vencimiento: selectedObra.fechaFinIso ?? '2025-05-03',
      estatus: 'VIGENTE',
    };
  });

  /** Valida fechas y monto asegurado antes de registrar o actualizar la póliza en el servidor. */
  const handleSavePoliza = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolizaError(null);

    const monto = Number(polizaForm.monto_asegurado);
    const errs: Record<string, string> = {};
    if (!polizaForm.numero_poliza.trim()) {
      errs.numero_poliza = 'Captura el número de póliza.';
    }
    if (!polizaForm.afianzadora.trim()) {
      errs.afianzadora = 'Captura el nombre de la afianzadora.';
    }
    if (!polizaForm.monto_asegurado || Number.isNaN(monto) || monto <= 0) {
      errs.monto_asegurado = 'El monto asegurado debe ser mayor a $0 MXN.';
    }
    if (!polizaForm.fecha_emision) {
      errs.fecha_emision = 'Captura la fecha de emisión.';
    }
    if (!polizaForm.fecha_vencimiento) {
      errs.fecha_vencimiento = 'Captura la fecha de vencimiento.';
    } else if (
      polizaForm.fecha_emision &&
      polizaForm.fecha_vencimiento < polizaForm.fecha_emision
    ) {
      errs.fecha_vencimiento = 'El vencimiento no puede ser anterior a la emisión.';
    }
    setPolizaFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingPoliza(true);
    try {
      const saved = await savePolizaForSelectedObra({
        id: editingPoliza?.id,
        tipo: polizaForm.tipo,
        numero_poliza: polizaForm.numero_poliza,
        afianzadora: polizaForm.afianzadora,
        monto_asegurado: monto,
        fecha_emision: polizaForm.fecha_emision,
        fecha_vencimiento: polizaForm.fecha_vencimiento,
        estatus: polizaForm.estatus,
        archivoNombre: polizaFiles[0]?.name ?? editingPoliza?.archivoNombre,
      });

      const okMsg = `Póliza de Fianza (${saved.tipo}) ${saved.numero_poliza} guardada correctamente.`;
      notifySuccess('Guardar póliza de fianza', okMsg);
      await onSaved(okMsg);
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : 'No se pudo registrar la póliza en el servidor.';
      setPolizaError(errText);
      notifyError('Guardar póliza de fianza', errText);
    } finally {
      setSavingPoliza(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => !savingPoliza && onClose()}
    >
      <form
        onSubmit={(e) => void handleSavePoliza(e)}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-line rounded-xl max-w-lg w-full p-5 shadow-xl space-y-3.5 text-xs max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-semibold text-fg">
              {editingPoliza ? 'Editar Póliza de Fianza' : 'Registrar Póliza de Fianza'}
            </h3>
          </div>
          <button
            type="button"
            disabled={savingPoliza}
            onClick={onClose}
            aria-label="Cerrar"
            className="text-fg-muted hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Tipo de póliza *
            </label>
            <select
              value={polizaForm.tipo}
              onChange={(e) =>
                setPolizaForm({
                  ...polizaForm,
                  tipo: e.target.value as TipoPolizaFianza,
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
            >
              <option value="ANTICIPO">ANTICIPO</option>
              <option value="CUMPLIMIENTO">CUMPLIMIENTO</option>
              <option value="VICIOS_OCULTOS">VICIOS_OCULTOS</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Estatus *
            </label>
            <select
              value={polizaForm.estatus}
              onChange={(e) =>
                setPolizaForm({
                  ...polizaForm,
                  estatus: e.target.value as 'VIGENTE' | 'POR_VENCER' | 'VENCIDA',
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
            >
              <option value="VIGENTE">VIGENTE</option>
              <option value="POR_VENCER">POR_VENCER</option>
              <option value="VENCIDA">VENCIDA</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Número de póliza *
            </label>
            <input
              type="text"
              value={polizaForm.numero_poliza}
              onChange={(e) => {
                setPolizaForm({ ...polizaForm, numero_poliza: e.target.value });
                setPolizaFieldErrors((p) => ({ ...p, numero_poliza: '' }));
              }}
              placeholder="Ej. FNZ-VO-2025-1102"
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas font-mono"
            />
            {polizaFieldErrors.numero_poliza && (
              <p className="text-[11px] text-danger-fg mt-1">
                {polizaFieldErrors.numero_poliza}
              </p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Monto asegurado MXN *
            </label>
            <input
              type="number"
              min={1}
              step="0.01"
              value={polizaForm.monto_asegurado}
              onChange={(e) => {
                setPolizaForm({ ...polizaForm, monto_asegurado: e.target.value });
                setPolizaFieldErrors((p) => ({ ...p, monto_asegurado: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {polizaFieldErrors.monto_asegurado && (
              <p className="text-[11px] text-danger-fg mt-1">
                {polizaFieldErrors.monto_asegurado}
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-fg-soft mb-1">
            Afianzadora *
          </label>
          <input
            type="text"
            value={polizaForm.afianzadora}
            onChange={(e) => {
              setPolizaForm({ ...polizaForm, afianzadora: e.target.value });
              setPolizaFieldErrors((p) => ({ ...p, afianzadora: '' }));
            }}
            placeholder="Ej. Afianzadora Aserta, S.A. de C.V."
            className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
          />
          {polizaFieldErrors.afianzadora && (
            <p className="text-[11px] text-danger-fg mt-1">{polizaFieldErrors.afianzadora}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Fecha de emisión *
            </label>
            <input
              type="date"
              value={polizaForm.fecha_emision}
              onChange={(e) => {
                setPolizaForm({ ...polizaForm, fecha_emision: e.target.value });
                setPolizaFieldErrors((p) => ({
                  ...p,
                  fecha_emision: '',
                  fecha_vencimiento: '',
                }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {polizaFieldErrors.fecha_emision && (
              <p className="text-[11px] text-danger-fg mt-1">
                {polizaFieldErrors.fecha_emision}
              </p>
            )}
          </div>
          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Fecha de vencimiento *
            </label>
            <input
              type="date"
              value={polizaForm.fecha_vencimiento}
              onChange={(e) => {
                setPolizaForm({ ...polizaForm, fecha_vencimiento: e.target.value });
                setPolizaFieldErrors((p) => ({ ...p, fecha_vencimiento: '' }));
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
            {polizaFieldErrors.fecha_vencimiento && (
              <p className="text-[11px] text-danger-fg mt-1">
                {polizaFieldErrors.fecha_vencimiento}
              </p>
            )}
          </div>
        </div>

        <FileDropzone
          files={polizaFiles}
          onChange={setPolizaFiles}
          maxFiles={1}
          accept=".pdf"
          helperText="Opcional: adjunta el archivo PDF de la póliza (máx. 25 MB)"
        />

        {polizaError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-2.5 rounded-lg bg-danger-bg border border-danger-line text-danger-fg"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{polizaError}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-line">
          <button
            type="button"
            disabled={savingPoliza}
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-line-strong font-medium cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={savingPoliza}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {savingPoliza && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{savingPoliza ? 'Guardando...' : 'Guardar póliza'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
