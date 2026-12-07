import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FileDropzone } from '../../common/FileDropzone';
import { useToast } from '../../common/ToastProvider';
import {
  obrasService,
  type BackendObraDocumentoPrevio,
  type BackendObraDocumentosPreviosRespuesta,
  type BackendTipoDocumentoPrevio,
  type BloqueDocumentoPrevio,
} from '../../../services/obras.service';
import { formatDocDate, triggerBlobDownload } from '../../../utils/formatters';

const BLOQUES_DOC_PREVIO: readonly {
  key: BloqueDocumentoPrevio;
  label: string;
  desc: string;
}[] = [
  {
    key: 'PLANEACION',
    label: 'Planeación',
    desc: 'Autorización de recursos, proyecto ejecutivo y factibilidad.',
  },
  {
    key: 'CONTRATACION',
    label: 'Contratación',
    desc: 'Licitación, fallo, contrato formalizado y garantías.',
  },
  {
    key: 'INICIO_OPERATIVO',
    label: 'Inicio Operativo',
    desc: 'Entrega del sitio, programa de obra y documentos de arranque.',
  },
];

interface ExpedientePrevioSectionProps {
  idObraNum: number | null;
  canManageLegal: boolean;
  onDocumentsChanged: () => Promise<void>;
}

/**
 * Sección del Expediente Previo al Inicio de Obra (checklist flexible en 3 bloques:
 * Planeación, Contratación e Inicio Operativo).
 * Gestiona la consulta del catálogo, subida multipart de documentos, descarga y retiro.
 */
export const ExpedientePrevioSection: React.FC<ExpedientePrevioSectionProps> = ({
  idObraNum,
  canManageLegal,
  onDocumentsChanged,
}) => {
  const { notifySuccess, notifyError } = useToast();

  const [tiposDocPrevio, setTiposDocPrevio] = useState<BackendTipoDocumentoPrevio[]>([]);
  const [previosData, setPreviosData] = useState<BackendObraDocumentosPreviosRespuesta | null>(
    null
  );
  const [loadingPrevios, setLoadingPrevios] = useState(true);
  const [previosError, setPreviosError] = useState<string | null>(null);
  const [deletingPrevioId, setDeletingPrevioId] = useState<number | null>(null);
  const [downloadingPrevioId, setDownloadingPrevioId] = useState<number | null>(null);

  // Estado del modal de carga de documento previo
  const [showPrevioModal, setShowPrevioModal] = useState(false);
  const [previoTipoId, setPrevioTipoId] = useState('');
  const [previoObservaciones, setPrevioObservaciones] = useState('');
  const [previoFiles, setPrevioFiles] = useState<File[]>([]);
  const [previoFieldErrors, setPrevioFieldErrors] = useState<Record<string, string>>({});
  const [previoSubmitError, setPrevioSubmitError] = useState<string | null>(null);
  const [uploadingPrevio, setUploadingPrevio] = useState(false);

  /** Consulta el catálogo maestro de tipos previos y los archivos ya cargados en la obra. */
  const loadDocumentosPrevios = useCallback(async () => {
    if (!idObraNum) {
      setPreviosData(null);
      setLoadingPrevios(false);
      return;
    }
    setLoadingPrevios(true);
    setPreviosError(null);
    try {
      const [tiposList, res] = await Promise.all([
        obrasService.listTiposDocumentoPrevio().catch(() => [] as BackendTipoDocumentoPrevio[]),
        obrasService.listDocumentosPrevios(idObraNum),
      ]);
      if (tiposList.length > 0) {
        setTiposDocPrevio(tiposList);
      }
      setPreviosData(res);
    } catch (err) {
      setPreviosError(
        err instanceof Error
          ? err.message
          : 'No se pudo consultar el expediente previo al inicio de obra.'
      );
    } finally {
      setLoadingPrevios(false);
    }
  }, [idObraNum]);

  useEffect(() => {
    let cancelled = false;
    if (!idObraNum) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setPreviosData(null);
          setLoadingPrevios(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    Promise.all([
      obrasService.listTiposDocumentoPrevio().catch(() => [] as BackendTipoDocumentoPrevio[]),
      obrasService.listDocumentosPrevios(idObraNum),
    ])
      .then(([tiposList, res]) => {
        if (!cancelled) {
          if (tiposList.length > 0) setTiposDocPrevio(tiposList);
          setPreviosData(res);
          setPreviosError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreviosError(
            err instanceof Error
              ? err.message
              : 'No se pudo consultar el expediente previo al inicio de obra.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPrevios(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idObraNum]);

  const previosResumen = previosData?.resumen_checklist ?? null;
  const previosDocs = useMemo(() => previosData?.documentos ?? [], [previosData]);

  const checklistItems = useMemo(() => {
    if (previosResumen && previosResumen.detalle_checklist.length > 0) {
      return previosResumen.detalle_checklist;
    }
    return tiposDocPrevio.map((t) => ({
      id_tipo_doc: t.id_tipo_doc,
      clave: t.clave,
      nombre: t.nombre,
      bloque: t.bloque,
      obligatorio_recomendado: t.obligatorio_recomendado,
      cargado: false,
      cantidad_archivos: 0,
    }));
  }, [previosResumen, tiposDocPrevio]);

  const previosByTipoId = useMemo(() => {
    const map: Record<number, BackendObraDocumentoPrevio[]> = {};
    for (const d of previosDocs) {
      const current = map[d.id_tipo_doc] ?? [];
      current.push(d);
      map[d.id_tipo_doc] = current;
    }
    return map;
  }, [previosDocs]);

  const previosPct = Math.min(
    100,
    Math.max(0, Number(previosResumen?.porcentaje_completitud ?? 0))
  );

  /** Abre el modal preseleccionando el tipo indicado o el primer documento aún pendiente. */
  const openPrevioModal = (presetTipoId?: number) => {
    setPrevioFieldErrors({});
    setPrevioSubmitError(null);
    setPrevioObservaciones('');
    setPrevioFiles([]);
    const fallbackId =
      presetTipoId ??
      previosData?.resumen_checklist.detalle_checklist.find((i) => !i.cargado)?.id_tipo_doc ??
      tiposDocPrevio[0]?.id_tipo_doc ??
      previosData?.resumen_checklist.detalle_checklist[0]?.id_tipo_doc;
    setPrevioTipoId(fallbackId ? String(fallbackId) : '');
    setShowPrevioModal(true);
  };

  /** Sube un documento previo en FormData (id_tipo_doc, observaciones?, archivo) y sincroniza ambos expedientes. */
  const handleUploadDocumentoPrevio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idObraNum) return;
    setPrevioSubmitError(null);

    const errs: Record<string, string> = {};
    const idTipoNum = Number(previoTipoId);
    if (!previoTipoId || !Number.isInteger(idTipoNum) || idTipoNum <= 0) {
      errs.tipo = 'Selecciona el tipo de documento previo.';
    }
    if (previoFiles.length === 0) {
      errs.archivo = 'Adjunta un archivo PDF, JPG o PNG (máx. 25 MB).';
    }
    setPrevioFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setUploadingPrevio(true);
    try {
      const formData = new FormData();
      formData.append('id_tipo_doc', String(idTipoNum));
      if (previoObservaciones.trim()) {
        formData.append('observaciones', previoObservaciones.trim());
      }
      formData.append('archivo', previoFiles[0]);

      const uploaded = await obrasService.uploadDocumentoPrevio(idObraNum, formData);
      setShowPrevioModal(false);
      setPrevioFiles([]);
      setPrevioObservaciones('');
      setPrevioFieldErrors({});
      notifySuccess(
        'Subir documento previo',
        `"${uploaded.nombre_original}" cargado en ${uploaded.nombre_tipo_doc}.`
      );
      await Promise.all([loadDocumentosPrevios(), onDocumentsChanged()]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el documento previo en el servidor.';
      setPrevioSubmitError(msg);
      notifyError('Subir documento previo', msg);
    } finally {
      setUploadingPrevio(false);
    }
  };

  const handleDownloadDocumentoPrevio = async (doc: BackendObraDocumentoPrevio) => {
    if (!idObraNum) return;
    setDownloadingPrevioId(doc.id_doc_previo);
    try {
      const { blob, fileName } = await obrasService.downloadDocumentoObra(
        idObraNum,
        'DOCUMENTO_PREVIO',
        doc.id_doc_previo
      );
      const resolvedName =
        fileName || doc.nombre_original || `documento_previo_${doc.id_doc_previo}`;
      triggerBlobDownload(blob, resolvedName);
      notifySuccess('Descargar documento previo', `Archivo "${resolvedName}" descargado.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el documento previo desde el servidor.';
      setPreviosError(msg);
      notifyError('Descargar documento previo', msg);
    } finally {
      setDownloadingPrevioId(null);
    }
  };

  const handleDeleteDocumentoPrevio = async (doc: BackendObraDocumentoPrevio) => {
    if (!idObraNum) return;
    setDeletingPrevioId(doc.id_doc_previo);
    try {
      await obrasService.deleteDocumentoPrevio(idObraNum, doc.id_doc_previo);
      notifySuccess(
        'Quitar documento previo',
        `"${doc.nombre_original}" fue retirado del expediente previo.`
      );
      await Promise.all([loadDocumentosPrevios(), onDocumentsChanged()]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo quitar el documento previo del expediente.';
      setPreviosError(msg);
      notifyError('Quitar documento previo', msg);
    } finally {
      setDeletingPrevioId(null);
    }
  };

  return (
    <>
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ClipboardList className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-fg">
                Expediente Previo al Inicio de Obra
              </h2>
              <p className="text-[11px] text-fg-muted">
                Checklist flexible e informativo previo al arranque — no bloquea la apertura de
                bitácora ni la operación de la obra.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingPrevios || !idObraNum}
              onClick={() => void loadDocumentosPrevios()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-line-strong bg-canvas hover:border-brand text-[11px] font-medium text-fg-soft cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPrevios ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
            {canManageLegal && idObraNum && (
              <button
                type="button"
                onClick={() => openPrevioModal()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Subir documento</span>
              </button>
            )}
          </div>
        </div>

        {/* Barra de progreso informativa */}
        <div className="px-5 py-3.5 bg-canvas/60 border-b border-line space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-fg">
              {previosResumen
                ? `${previosResumen.recomendados_cargados} / ${previosResumen.total_recomendados} documentos recomendados cargados`
                : '0 / 9 documentos recomendados cargados'}
              <span className="font-normal text-fg-muted ml-2">
                ({previosDocs.length} archivo(s) en repositorio previo)
              </span>
            </span>
            <span className="text-[11px] font-semibold text-accent">
              {previosPct.toFixed(0)}% completitud referencial
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-subtle overflow-hidden">
            <div
              className="h-full rounded-full bg-ok-solid transition-all duration-300"
              style={{ width: `${previosPct}%` }}
            />
          </div>
        </div>

        {previosError && (
          <div
            role="alert"
            className="m-4 flex items-center justify-between gap-2 p-3 rounded-lg bg-danger-bg border border-danger-line text-danger-fg text-xs"
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{previosError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadDocumentosPrevios()}
              className="underline font-medium cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        )}

        {loadingPrevios ? (
          <div className="p-8 flex flex-col items-center justify-center gap-2 text-xs text-fg-muted">
            <Loader2 className="w-5 h-5 animate-spin text-accent" />
            <span>Consultando checklist previo al inicio de obra...</span>
          </div>
        ) : checklistItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-fg-muted">
            No hay tipos de documento previo configurados en el catálogo para esta obra.
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            {BLOQUES_DOC_PREVIO.map((bloque) => {
              const itemsDelBloque = checklistItems.filter(
                (i) => i.bloque.toUpperCase() === bloque.key
              );
              const cargadosBloque = itemsDelBloque.filter((i) => i.cargado).length;

              return (
                <div
                  key={bloque.key}
                  className="rounded-xl border border-line bg-canvas/40 flex flex-col overflow-hidden"
                >
                  <div className="px-4 py-3 bg-canvas border-b border-line flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-fg text-xs">{bloque.label}</h3>
                      <p className="text-[10px] text-fg-muted">{bloque.desc}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-info-bg text-accent text-[10px] font-semibold shrink-0">
                      {cargadosBloque}/{itemsDelBloque.length}
                    </span>
                  </div>

                  <div className="divide-y divide-line flex-1">
                    {itemsDelBloque.map((item) => {
                      const archivosTipo = previosByTipoId[item.id_tipo_doc] ?? [];
                      return (
                        <div key={item.id_tipo_doc} className="p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-fg leading-snug">{item.nombre}</p>
                              <p className="text-[10px] text-fg-muted font-mono">
                                {item.clave} ·{' '}
                                {item.obligatorio_recomendado ? 'Recomendado' : 'Opcional'}
                              </p>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                                item.cargado
                                  ? 'bg-ok-bg text-ok-fg'
                                  : 'bg-warn-bg text-warn-fg'
                              }`}
                            >
                              {item.cargado ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              <span>{item.cargado ? 'Cargado' : 'Pendiente'}</span>
                            </span>
                          </div>

                          {archivosTipo.length > 0 && (
                            <ul className="space-y-1.5 pt-1">
                              {archivosTipo.map((arch) => {
                                const isDownloading = downloadingPrevioId === arch.id_doc_previo;
                                const isDeleting = deletingPrevioId === arch.id_doc_previo;
                                return (
                                  <li
                                    key={arch.id_doc_previo}
                                    className="p-2 rounded-lg bg-surface border border-line space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="font-medium text-fg text-[11px] truncate">
                                          {arch.nombre_original}
                                        </p>
                                        <p className="text-[10px] text-fg-muted">
                                          {formatDocDate(arch.fecha_carga)} ·{' '}
                                          {arch.usuario_carga ?? 'Usuario'}
                                        </p>
                                        {arch.observaciones && (
                                          <p className="text-[10px] text-fg-soft italic mt-0.5">
                                            {arch.observaciones}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isDownloading || isDeleting}
                                        onClick={() => void handleDownloadDocumentoPrevio(arch)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line-strong bg-canvas hover:border-brand text-[10px] font-semibold text-accent cursor-pointer disabled:opacity-50"
                                      >
                                        {isDownloading ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Download className="w-3 h-3" />
                                        )}
                                        <span>Descargar</span>
                                      </button>

                                      {canManageLegal && (
                                        <button
                                          type="button"
                                          disabled={isDeleting || isDownloading}
                                          onClick={() => void handleDeleteDocumentoPrevio(arch)}
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line-strong hover:border-danger-solid text-[10px] font-semibold text-danger-fg cursor-pointer disabled:opacity-50"
                                        >
                                          {isDeleting ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : (
                                            <Trash2 className="w-3 h-3" />
                                          )}
                                          <span>Quitar</span>
                                        </button>
                                      )}
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}

                          {canManageLegal && (
                            <div className="flex justify-end pt-0.5">
                              <button
                                type="button"
                                onClick={() => openPrevioModal(item.id_tipo_doc)}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-accent hover:underline cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>
                                  {item.cargado ? 'Agregar otro archivo' : 'Subir archivo'}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL: Subir Documento Previo al Inicio de Obra */}
      {showPrevioModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => !uploadingPrevio && setShowPrevioModal(false)}
        >
          <form
            onSubmit={(e) => void handleUploadDocumentoPrevio(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-surface border border-line rounded-xl max-w-lg w-full p-5 shadow-xl space-y-4 text-xs max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Upload className="w-4 h-4 text-accent" />
                <div>
                  <h3 className="text-sm font-semibold text-fg">
                    Subir documento previo al inicio de obra
                  </h3>
                  <p className="text-[11px] text-fg-muted">
                    Adjunta un comprobante o documento referencial para el expediente de arranque.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={uploadingPrevio}
                onClick={() => setShowPrevioModal(false)}
                aria-label="Cerrar"
                className="text-fg-muted hover:text-fg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Tipo de documento previo *
              </label>
              <select
                value={previoTipoId}
                disabled={uploadingPrevio}
                onChange={(e) => {
                  setPrevioTipoId(e.target.value);
                  setPrevioFieldErrors((p) => ({ ...p, tipo: '' }));
                }}
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
              >
                <option value="">Selecciona un documento del checklist...</option>
                {BLOQUES_DOC_PREVIO.map((bloque) => {
                  const opts = checklistItems.filter(
                    (i) => i.bloque.toUpperCase() === bloque.key
                  );
                  if (opts.length === 0) return null;
                  return (
                    <optgroup key={bloque.key} label={bloque.label}>
                      {opts.map((opt) => (
                        <option key={opt.id_tipo_doc} value={String(opt.id_tipo_doc)}>
                          {opt.nombre} ({opt.clave})
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              {previoFieldErrors.tipo && (
                <p className="text-[11px] text-danger-fg mt-1">{previoFieldErrors.tipo}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Archivo físico (PDF, JPG o PNG · máx. 25 MB) *
              </label>
              <FileDropzone
                files={previoFiles}
                onChange={(f) => {
                  setPrevioFiles(f);
                  setPrevioFieldErrors((p) => ({ ...p, archivo: '' }));
                }}
                maxFiles={1}
                accept=".pdf,.jpg,.jpeg,.png"
                disabled={uploadingPrevio}
                helperText="Formatos permitidos: .pdf, .jpg, .jpeg, .png · Máx. 25 MB"
              />
              {previoFieldErrors.archivo && (
                <p className="text-[11px] text-danger-fg mt-1">{previoFieldErrors.archivo}</p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-fg-soft mb-1">
                Observaciones (opcional)
              </label>
              <textarea
                rows={2}
                disabled={uploadingPrevio}
                value={previoObservaciones}
                onChange={(e) => setPrevioObservaciones(e.target.value)}
                placeholder="Ej. Oficio de autorización de inversión folio 2025-SOP-014."
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
              />
            </div>

            {previoSubmitError && (
              <div
                role="alert"
                className="flex items-start gap-2 p-2.5 rounded-lg bg-danger-bg border border-danger-line text-danger-fg"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{previoSubmitError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-line">
              <button
                type="button"
                disabled={uploadingPrevio}
                onClick={() => setShowPrevioModal(false)}
                className="px-3 py-1.5 rounded-lg border border-line-strong font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={uploadingPrevio}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
              >
                {uploadingPrevio && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{uploadingPrevio ? 'Subiendo archivo...' : 'Subir documento'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
