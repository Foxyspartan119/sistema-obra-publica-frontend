import React, { useMemo, useState } from 'react';
import { Download, FolderOpen, Loader2 } from 'lucide-react';
import { FileDropzone } from '../../common/FileDropzone';
import { useToast } from '../../common/ToastProvider';
import {
  bitacoraService,
  type BackendPruebaCalidad,
} from '../../../services/bitacora.service';
import type { BackendTipoEnsayo } from '../../../services/admin.service';
import type { BackendConceptoObra } from '../../../services/obras.service';
import { getFileDisplayName } from '../../../utils/formatters';

interface BitacoraCalidadTabProps {
  idObraNum: number | null;
  isSupervisor: boolean;
  pruebas: BackendPruebaCalidad[];
  conceptos: BackendConceptoObra[];
  tiposEnsayo: BackendTipoEnsayo[];
  downloadingDocKey: string | null;
  onDownloadPruebaPdf: (idPrueba: number, fallbackName: string) => void;
  onError: (msg: string) => void;
  onDataChanged: () => Promise<void>;
  onNavigateSection?: (section: string) => void;
}

/**
 * Pestaña de Control de Calidad y Pruebas de Laboratorio.
 * Permite al Supervisor subir dictámenes en PDF asociados a un concepto de obra y
 * muestra el historial con resaltado automático de ensayos RECHAZADOS.
 */
export const BitacoraCalidadTab: React.FC<BitacoraCalidadTabProps> = ({
  idObraNum,
  isSupervisor,
  pruebas,
  conceptos,
  tiposEnsayo,
  downloadingDocKey,
  onDownloadPruebaPdf,
  onError,
  onDataChanged,
  onNavigateSection,
}) => {
  const { notifySuccess, notifyError } = useToast();

  const [calConceptoId, setCalConceptoId] = useState('');
  const [calEnsayoId, setCalEnsayoId] = useState('');
  const [calDictamen, setCalDictamen] = useState<'APROBADO' | 'RECHAZADO'>('APROBADO');
  const [calFecha, setCalFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [calValor, setCalValor] = useState('');
  const [calFiles, setCalFiles] = useState<File[]>([]);
  const [calFieldErrors, setCalFieldErrors] = useState<Record<string, string>>({});
  const [savingPrueba, setSavingPrueba] = useState(false);

  // Índices rápidos O(1) para resolver nombres de concepto y tipo de ensayo en el listado
  const conceptosById = useMemo(() => {
    const map: Record<number, BackendConceptoObra> = {};
    for (const c of conceptos) map[c.id_obra_concepto] = c;
    return map;
  }, [conceptos]);

  const ensayosById = useMemo(() => {
    const map: Record<number, BackendTipoEnsayo> = {};
    for (const e of tiposEnsayo) map[e.id_tipo_ensayo] = e;
    return map;
  }, [tiposEnsayo]);

  /** Registra una prueba de laboratorio y su dictamen PDF vía POST /calidad-pruebas/upload. */
  const handleUploadPruebaCalidad = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!calConceptoId) errs.concepto = 'Selecciona un concepto de la obra.';
    if (!calEnsayoId) errs.ensayo = 'Selecciona el tipo de ensayo.';
    if (!calFecha) errs.fecha = 'Selecciona la fecha de muestreo.';
    if (!calValor.trim()) errs.valor = 'Captura el valor obtenido en laboratorio.';
    if (calFiles.length === 0) errs.archivo = 'Adjunta el reporte de laboratorio en PDF.';
    setCalFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSavingPrueba(true);
    try {
      const created = await bitacoraService.uploadPruebaCalidad({
        idObraConcepto: Number(calConceptoId),
        idTipoEnsayo: Number(calEnsayoId),
        claveDictamen: calDictamen,
        fechaMuestreo: calFecha,
        valorObtenido: calValor.trim(),
        archivo: calFiles[0],
      });
      notifySuccess(
        'Registrar prueba de laboratorio',
        `Prueba #${created.id_prueba} (${created.clave_dictamen ?? calDictamen}) registrada con reporte PDF.`
      );
      setCalValor('');
      setCalFiles([]);
      setCalFieldErrors({});
      await onDataChanged();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo subir la prueba de laboratorio.';
      onError(msg);
      notifyError('Registrar prueba de laboratorio', msg);
    } finally {
      setSavingPrueba(false);
    }
  };

  return (
    <div className="space-y-5">
      {isSupervisor && idObraNum && (
        <form
          onSubmit={(e) => void handleUploadPruebaCalidad(e)}
          className="bg-surface border border-line rounded-xl p-5 space-y-4 text-xs"
        >
          <div>
            <h2 className="text-sm font-semibold text-fg">
              Registrar Prueba de Laboratorio
            </h2>
            <p className="text-[11px] text-fg-muted">
              Sube el dictamen PDF de laboratorio; pruebas RECHAZADAS generan advertencias
              automáticas en estimaciones y reportes.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Concepto de obra *
              </label>
              <select
                value={calConceptoId}
                disabled={savingPrueba}
                onChange={(e) => setCalConceptoId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
              >
                <option value="">Selecciona concepto</option>
                {conceptos.map((c) => (
                  <option key={c.id_obra_concepto} value={String(c.id_obra_concepto)}>
                    {c.clave_concepto} · {c.descripcion.slice(0, 50)}
                  </option>
                ))}
              </select>
              {calFieldErrors.concepto && (
                <p className="text-[11px] text-danger-fg mt-1">{calFieldErrors.concepto}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Tipo de ensayo *
              </label>
              <select
                value={calEnsayoId}
                disabled={savingPrueba}
                onChange={(e) => setCalEnsayoId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
              >
                <option value="">Selecciona ensayo</option>
                {tiposEnsayo.map((t) => (
                  <option key={t.id_tipo_ensayo} value={String(t.id_tipo_ensayo)}>
                    {t.clave} · {t.nombre}
                  </option>
                ))}
              </select>
              {calFieldErrors.ensayo && (
                <p className="text-[11px] text-danger-fg mt-1">{calFieldErrors.ensayo}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Dictamen *
              </label>
              <select
                value={calDictamen}
                disabled={savingPrueba}
                onChange={(e) =>
                  setCalDictamen(e.target.value as 'APROBADO' | 'RECHAZADO')
                }
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
              >
                <option value="APROBADO">APROBADO</option>
                <option value="RECHAZADO">RECHAZADO</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Fecha de muestreo *
              </label>
              <input
                type="date"
                disabled={savingPrueba}
                value={calFecha}
                onChange={(e) => setCalFecha(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
              {calFieldErrors.fecha && (
                <p className="text-[11px] text-danger-fg mt-1">{calFieldErrors.fecha}</p>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Valor obtenido *
              </label>
              <input
                type="text"
                disabled={savingPrueba}
                value={calValor}
                onChange={(e) => setCalValor(e.target.value)}
                placeholder="Ej. f'c = 262 kg/cm² (98% Proctor)"
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
              {calFieldErrors.valor && (
                <p className="text-[11px] text-danger-fg mt-1">{calFieldErrors.valor}</p>
              )}
            </div>
          </div>

          <div>
            <FileDropzone
              files={calFiles}
              onChange={setCalFiles}
              maxFiles={1}
              accept=".pdf"
              disabled={savingPrueba}
              helperText="Adjunta el reporte de laboratorio en PDF (máx. 25 MB) *"
            />
            {calFieldErrors.archivo && (
              <p className="text-[11px] text-danger-fg mt-1">{calFieldErrors.archivo}</p>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPrueba}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
            >
              {savingPrueba && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{savingPrueba ? 'Subiendo prueba...' : 'Registrar prueba PDF'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Listado de pruebas registradas */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between text-xs">
          <span className="font-semibold text-fg">
            Pruebas de laboratorio registradas ({pruebas.length})
          </span>
          <span className="text-fg-muted text-[11px]">
            Dictámenes y reportes oficiales en PDF
          </span>
        </div>

        {pruebas.length === 0 ? (
          <div className="p-8 text-center text-xs text-fg-muted">
            Aún no hay pruebas de laboratorio registradas para esta obra.
          </div>
        ) : (
          <div className="divide-y divide-line text-xs">
            {pruebas.map((p) => {
              const isRechazada = (p.clave_dictamen ?? '').toUpperCase() === 'RECHAZADO';
              const conc = conceptosById[p.id_obra_concepto];
              const ens = ensayosById[p.id_tipo_ensayo];
              return (
                <div
                  key={p.id_prueba}
                  className={`p-4 flex flex-wrap items-center justify-between gap-3 ${
                    isRechazada ? 'bg-danger-bg/35' : ''
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-accent">
                        {conc?.clave_concepto ?? `Concepto #${p.id_obra_concepto}`}
                      </span>
                      <span className="font-semibold text-fg">
                        {ens?.nombre ?? `Ensayo #${p.id_tipo_ensayo}`}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          isRechazada
                            ? 'bg-danger-bg text-danger-fg'
                            : 'bg-ok-bg text-ok-fg'
                        }`}
                      >
                        {p.clave_dictamen ?? 'DICTAMINADA'}
                      </span>
                    </div>
                    <p className="text-[11px] text-fg-muted">
                      Muestreo: <strong>{p.fecha_muestreo}</strong> · Resultado:{' '}
                      <strong className="text-fg">{p.valor_obtenido}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={downloadingDocKey === `PRUEBA_CALIDAD-${p.id_prueba}`}
                      onClick={() =>
                        onDownloadPruebaPdf(
                          p.id_prueba,
                          getFileDisplayName(
                            p.url_reporte_laboratorio,
                            `prueba_laboratorio_${p.fecha_muestreo}.pdf`
                          )
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-line-strong bg-canvas hover:border-brand text-[11px] font-semibold text-accent cursor-pointer disabled:opacity-50"
                    >
                      {downloadingDocKey === `PRUEBA_CALIDAD-${p.id_prueba}` ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span className="truncate max-w-48">
                        {getFileDisplayName(p.url_reporte_laboratorio, 'Reporte PDF')}
                      </span>
                    </button>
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
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
