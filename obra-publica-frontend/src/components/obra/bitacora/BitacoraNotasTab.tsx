import type React from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
  Lock,
  Pencil,
  ShieldCheck,
} from 'lucide-react';
import type { BackendBitacoraNota } from '../../../services/bitacora.service';
import { formatDateTime, getFileDisplayName } from '../../../utils/formatters';

interface BitacoraNotasTabProps {
  loading: boolean;
  idObraNum: number | null;
  notas: BackendBitacoraNota[];
  notasPage: number;
  pageSize: number;
  currentUserId: number | null;
  isOperationalRole: boolean;
  isDirectivo: boolean;
  downloadingDocKey: string | null;
  onEditNota: (nota: BackendBitacoraNota) => void;
  onSignNota: (nota: BackendBitacoraNota) => void;
  onDownloadEvidencia: (idEvidencia: number, fallbackName: string) => void;
  onNavigateSection?: (section: string) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

/**
 * Determina el mínimo de evidencias fotográficas exigidas por normativa según el tipo de nota.
 * Las notas de terminación de obra requieren al menos 6 fotografías de respaldo.
 */
function getMinFotosForNota(clave?: string | null): number {
  const upper = (clave ?? '').trim().toUpperCase();
  return upper.includes('TERMINACION') ? 6 : 0;
}

/**
 * Pestaña de Bitácora Electrónica Multifirma.
 * Muestra las notas paginadas desde el servidor con el avance de firmas (0/3 a 3/3),
 * sellos digitales SAT, evidencias descargables y acciones condicionadas por rol y autoría.
 */
export const BitacoraNotasTab: React.FC<BitacoraNotasTabProps> = ({
  loading,
  idObraNum,
  notas,
  notasPage,
  pageSize,
  currentUserId,
  isOperationalRole,
  isDirectivo,
  downloadingDocKey,
  onEditNota,
  onSignNota,
  onDownloadEvidencia,
  onNavigateSection,
  onPrevPage,
  onNextPage,
}) => {
  return (
    <div className="space-y-4">
      {loading ? (
        <div className="bg-surface border border-line rounded-xl p-10 flex flex-col items-center justify-center gap-2 text-xs text-fg-muted">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          <span>Consultando notas de bitácora...</span>
        </div>
      ) : !idObraNum ? (
        <div className="bg-surface border border-line rounded-xl p-10 text-center text-xs text-fg-muted">
          Selecciona una obra en &quot;Mis Obras&quot; para consultar su bitácora.
        </div>
      ) : notas.length === 0 ? (
        <div className="bg-surface border border-line rounded-xl p-10 text-center text-xs text-fg-muted">
          No hay notas registradas en la página {notasPage} de la bitácora.
        </div>
      ) : (
        <div className="space-y-3">
          {notas.map((nota) => {
            // Regla de inmutabilidad: solo el autor puede editar mientras la nota tenga 0 firmas.
            const firmasCount = nota.firmas.length;
            const isAuthor = currentUserId !== null && nota.id_usuario === currentUserId;
            const canEdit = isAuthor && firmasCount === 0 && !isDirectivo;
            const userAlreadySigned =
              currentUserId !== null && nota.firmas.some((f) => f.id_usuario === currentUserId);
            const canSign = isOperationalRole && !userAlreadySigned && !isDirectivo;

            const minFotosNota = getMinFotosForNota(nota.clave_tipo_nota);
            const fotosActuales = nota.evidencias.length;

            return (
              <article
                key={nota.id_nota}
                className="bg-surface border border-line rounded-xl p-5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-accent">
                      Nota N.º {nota.consecutivo_nota}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-subtle text-[10px] font-semibold text-fg-soft">
                      {nota.clave_tipo_nota ?? `TIPO #${nota.id_tipo_nota}`}
                    </span>
                    <span className="text-[11px] text-fg-muted">
                      · {formatDateTime(nota.fecha_registro)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${
                        firmasCount >= 3
                          ? 'bg-ok-bg text-ok-fg border-ok-line'
                          : firmasCount > 0
                          ? 'bg-info-bg text-info-fg border-info-line'
                          : 'bg-warn-bg text-warn-fg border-warn-line'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{firmasCount}/3 firmas</span>
                    </span>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onEditNota(nota)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line-strong hover:border-brand text-[11px] font-semibold text-fg-soft cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Editar</span>
                      </button>
                    )}

                    {canSign && (
                      <button
                        type="button"
                        onClick={() => onSignNota(nota)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-brand hover:bg-brand-hover text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Firmar nota (SAT)</span>
                      </button>
                    )}
                  </div>
                </div>

                <h3 className="text-sm font-semibold text-fg">{nota.asunto}</h3>
                <p className="text-fg-soft leading-relaxed whitespace-pre-wrap">
                  {nota.descripcion}
                </p>

                {/* Lista de firmas estampadas */}
                <div className="p-3 rounded-lg bg-canvas border border-line space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-fg">
                      Multifirma electrónica ({firmasCount}/3 perfiles operativos)
                    </span>
                    <span className="text-fg-muted">
                      {firmasCount > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" /> Inmutable tras primera firma
                        </span>
                      ) : (
                        'Editable por autor hasta primera firma'
                      )}
                    </span>
                  </div>

                  <div className="h-1.5 bg-subtle rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        firmasCount >= 3 ? 'bg-ok-solid' : 'bg-brand'
                      }`}
                      style={{ width: `${Math.min(100, (firmasCount / 3) * 100)}%` }}
                    />
                  </div>

                  {nota.firmas.length === 0 ? (
                    <p className="text-[11px] text-fg-muted">
                      Sin firmas estampadas aún. Residente, Supervisor y Superintendente pueden
                      firmar esta nota.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {nota.firmas.map((f) => (
                        <div
                          key={f.id_firma}
                          className="p-2.5 rounded-lg bg-ok-bg/40 border border-ok-line space-y-0.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-fg truncate">
                              {f.nombre_usuario
                                ? `${f.nombre_usuario}${f.rol_usuario ? ` (${f.rol_usuario})` : ''}`
                                : `Usuario #${f.id_usuario}`}
                            </span>
                            <CheckCircle2 className="w-3.5 h-3.5 text-ok-fg shrink-0" />
                          </div>
                          <p className="text-[10px] text-fg-muted">
                            {formatDateTime(f.fecha_firma)}
                          </p>
                          <p
                            className="text-[9px] font-mono text-ok-fg truncate"
                            title={f.sello_digital}
                          >
                            {f.sello_digital}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Evidencias adjuntas e indicador de fotos mínimas */}
                {(fotosActuales > 0 || minFotosNota > 0) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                    {minFotosNota > 0 && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          fotosActuales >= minFotosNota
                            ? 'bg-ok-bg text-ok-fg'
                            : 'bg-warn-bg text-warn-fg'
                        }`}
                      >
                        <Camera className="w-3 h-3" />
                        <span>
                          {fotosActuales} / {minFotosNota} fotos mínimas
                        </span>
                      </span>
                    )}
                    {fotosActuales > 0 && (
                      <>
                        <span className="inline-flex items-center gap-1 font-semibold text-accent">
                          <Camera className="w-3.5 h-3.5" />
                          {fotosActuales} evidencia(s):
                        </span>
                        {nota.evidencias.map((ev) => {
                          const docKey = `EVIDENCIA-${ev.id_evidencia}`;
                          const fallbackFile = getFileDisplayName(
                            ev.ruta_archivo,
                            `evidencia_${ev.id_evidencia}`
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
                              <span className="truncate max-w-48">{label}</span>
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
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Paginación real servidor (limit=20) */}
      <div className="flex items-center justify-between text-xs text-fg-muted">
        <span>
          Página {notasPage} · {notas.length} nota(s) en lote (máx. {pageSize})
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={notasPage === 1 || loading}
            onClick={onPrevPage}
            className="px-3 py-1.5 rounded-lg border border-line-strong disabled:opacity-40 cursor-pointer"
          >
            Anterior
          </button>
          <button
            type="button"
            disabled={notas.length < pageSize || loading}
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
