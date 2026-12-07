import React, { useState } from 'react';
import {
  Download,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useToast } from '../../common/ToastProvider';
import { obrasService, type BackendDocumentoObra } from '../../../services/obras.service';
import { formatDocDate, triggerBlobDownload } from '../../../utils/formatters';

interface ExpedienteDocumentalSectionProps {
  idObraNum: number | null;
  docs: BackendDocumentoObra[];
  loadingDocs: boolean;
  docsError: string | null;
  isDirectivo: boolean;
  onRefresh: () => void;
  onError: (msg: string) => void;
}

/**
 * Sección del Expediente Documental oficial de la obra (GET /obras/{id}/documentos — RF-ADM-07).
 * Consolida contratos, pólizas, CFDI, pruebas de laboratorio, dictámenes APU y evidencias
 * permitiendo su descarga binaria autenticada.
 */
export const ExpedienteDocumentalSection: React.FC<ExpedienteDocumentalSectionProps> = ({
  idObraNum,
  docs,
  loadingDocs,
  docsError,
  isDirectivo,
  onRefresh,
  onError,
}) => {
  const { notifySuccess, notifyError } = useToast();
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const handleDownloadDocumento = async (doc: BackendDocumentoObra) => {
    if (!idObraNum) return;
    const key = `${doc.categoria}-${doc.id_documento}`;
    setDownloadingKey(key);
    try {
      const { blob, fileName } = await obrasService.downloadDocumentoObra(
        idObraNum,
        doc.categoria,
        doc.id_documento
      );
      const resolvedName = fileName || doc.nombre_archivo || `documento_${doc.id_documento}`;
      triggerBlobDownload(blob, resolvedName);
      notifySuccess('Descargar documento de obra', `Archivo "${resolvedName}" descargado.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el documento desde el servidor.';
      onError(msg);
      notifyError('Descargar documento de obra', msg);
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div className="bg-surface border border-line rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FolderOpen className="w-4 h-4 text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-fg">
              Expediente documental de la obra ({docs.length})
            </h2>
            <p className="text-[11px] text-fg-muted">
              Consulta y descarga oficial del expediente documental de la obra
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isDirectivo && (
            <span className="text-[11px] text-fg-muted">Consulta en solo lectura</span>
          )}
          <button
            type="button"
            disabled={loadingDocs || !idObraNum}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-line-strong bg-canvas hover:border-brand text-[11px] font-medium text-fg-soft cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDocs ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {docsError && (
        <div
          role="alert"
          className="m-4 flex items-center justify-between gap-2 p-3 rounded-lg bg-danger-bg border border-danger-line text-danger-fg text-xs"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{docsError}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="underline font-medium cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {loadingDocs ? (
        <div className="p-10 flex flex-col items-center justify-center gap-2 text-xs text-fg-muted">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          <span>Consultando documentos del expediente...</span>
        </div>
      ) : docs.length === 0 ? (
        <div className="p-10 text-center text-xs text-fg-muted">
          Aún no hay documentos físicos adjuntos en esta obra (contratos, pólizas, CFDI, pruebas de
          calidad, dictámenes APU o evidencias).
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-180 text-xs">
            <thead>
              <tr className="bg-canvas text-[10px] font-semibold uppercase text-fg-muted border-b border-line">
                <th className="py-2.5 px-4">Nombre de archivo</th>
                <th className="py-2.5 px-3">Tipo / Categoría</th>
                <th className="py-2.5 px-3">Fecha de carga</th>
                <th className="py-2.5 px-3">Usuario</th>
                <th className="py-2.5 px-4 text-right">Descarga</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {docs.map((doc) => {
                const key = `${doc.categoria}-${doc.id_documento}`;
                const isDownloading = downloadingKey === key;
                return (
                  <tr key={key} className="hover:bg-subtle/50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-accent shrink-0" />
                        <span className="font-medium text-fg truncate max-w-xs">
                          {doc.nombre_archivo}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded bg-info-bg text-accent text-[10px] font-semibold mr-1.5">
                        {doc.categoria}
                      </span>
                      <span className="text-[11px] text-fg-muted">{doc.tipo_documento}</span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-fg-muted">
                      {formatDocDate(doc.fecha_carga)}
                    </td>
                    <td className="py-3 px-3 text-fg-soft">
                      {doc.usuario_registro ?? 'Sistema'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => void handleDownloadDocumento(doc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong bg-canvas hover:border-brand text-[11px] font-semibold text-accent cursor-pointer disabled:opacity-50"
                      >
                        {isDownloading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>{isDownloading ? 'Descargando...' : 'Descargar'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
