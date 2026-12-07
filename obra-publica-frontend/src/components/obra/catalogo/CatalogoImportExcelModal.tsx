import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, ShieldAlert, Upload, X } from 'lucide-react';
import type { BackendImportacionExcelObra } from '../../../services/obras.service';
import { validarArchivoExcel } from '../../../utils/businessRules';
import {
  downloadCatalogoTemplateCsv,
  importarCatalogoMaestroExcel,
  importarConceptosObraExcel,
} from '../../../utils/excelImport';
import { useToast } from '../../common/ToastProvider';

interface CatalogoImportExcelModalProps {
  open: boolean;
  idObraNum: number | null;
  obraNombre: string;
  canImportObraExcel: boolean;
  canImportMaestroExcel: boolean;
  onClose: () => void;
  onImported: (message: string, stats: BackendImportacionExcelObra | null) => void;
}

/**
 * Modal drag-and-drop para carga masiva de catálogos desde Excel (.xlsx) hacia FastAPI,
 * soportando tanto el catálogo de la obra activa como el catálogo maestro institucional.
 */
export const CatalogoImportExcelModal: React.FC<CatalogoImportExcelModalProps> = ({
  open,
  idObraNum,
  obraNombre,
  canImportObraExcel,
  canImportMaestroExcel,
  onClose,
  onImported,
}) => {
  const { notifySuccess, notifyError } = useToast();
  const [importTarget, setImportTarget] = useState<'obra' | 'maestro'>(
    canImportObraExcel ? 'obra' : 'maestro'
  );
  const [importHoja, setImportHoja] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSelectedFile(null);
    setImportHoja('');
    setImportTarget(canImportObraExcel ? 'obra' : 'maestro');
    if (inputRef.current) inputRef.current.value = '';
  }, [open, canImportObraExcel]);

  if (!open) return null;

  const handleSelectFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const check = validarArchivoExcel(file);
    if (!check.valido) {
      setError(check.error ?? 'Archivo no válido (requiere .xlsx).');
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setError(null);
    setUploading(true);
    try {
      if (importTarget === 'obra') {
        if (!idObraNum) {
          throw new Error('Selecciona una obra válida para importar conceptos.');
        }
        const stats = await importarConceptosObraExcel(idObraNum, selectedFile, importHoja);
        const msg = `Importación Excel completada: ${stats.vinculados_a_obra} vinculados a obra · ${stats.reutilizados_maestro} reutilizados del catálogo maestro · ${stats.nuevos_en_maestro} nuevos en catálogo maestro.`;
        notifySuccess('Importar conceptos desde Excel', msg);
        onImported(msg, stats);
      } else {
        const imported = await importarCatalogoMaestroExcel(selectedFile, importHoja);
        const msg = `Catálogo maestro actualizado desde Excel: ${imported.length} concepto(s) maestro(s) procesados.`;
        notifySuccess('Importar catálogo maestro Excel', msg);
        onImported(msg, null);
      }
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo importar el archivo Excel (.xlsx) en el servidor.';
      setError(msg);
      notifyError('Importar catálogo desde Excel', msg);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => !uploading && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-line rounded-xl max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-ok-fg shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-fg">
                Importar Catálogo desde Excel (.xlsx)
              </h3>
              <p className="text-[11px] text-fg-muted mt-0.5">
                Carga un libro Excel (.xlsx) para registrar partidas y conceptos de forma masiva.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 text-fg-muted hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Destino de importación
            </label>
            <select
              value={importTarget}
              disabled={uploading}
              onChange={(e) => setImportTarget(e.target.value as 'obra' | 'maestro')}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
            >
              {canImportObraExcel && (
                <option value="obra">
                  Catálogo de la obra activa ({obraNombre || 'Obra seleccionada'})
                </option>
              )}
              {canImportMaestroExcel && (
                <option value="maestro">Catálogo Maestro Institucional</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-fg-soft mb-1">
              Nombre de hoja (opcional)
            </label>
            <input
              type="text"
              disabled={uploading}
              value={importHoja}
              onChange={(e) => setImportHoja(e.target.value)}
              placeholder="Ej. M0448 (vacío = primera hoja)"
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-canvas border border-line text-[11px]">
          <span className="text-fg-soft">Formato requerido: Excel (.xlsx)</span>
          <button
            type="button"
            onClick={downloadCatalogoTemplateCsv}
            className="inline-flex items-center gap-1 text-accent font-semibold hover:underline cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plantilla de columnas</span>
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleSelectFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-brand bg-info-bg/50'
              : 'border-line-strong hover:border-brand bg-canvas/50'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx"
            onChange={(e) => {
              handleSelectFile(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />
          <Upload className="w-7 h-7 text-ok-fg mx-auto mb-2" />
          <p className="text-xs font-semibold text-fg">
            {selectedFile
              ? `Archivo listo: ${selectedFile.name}`
              : 'Arrastra tu archivo Excel (.xlsx) aquí o haz clic para seleccionar'}
          </p>
          <p className="text-[11px] text-fg-muted mt-1">
            El servidor procesará partidas, conceptos maestro y vinculación a obra.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-lg bg-danger-bg border border-danger-line text-danger-fg"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-line-strong cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={() => void handleUpload()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-40 text-white font-semibold cursor-pointer"
          >
            {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{uploading ? 'Importando...' : 'Subir e importar Excel'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
