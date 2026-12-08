import React from 'react';
import { Calendar, Download, FolderOpen, Loader2, Pencil, Trash2 } from 'lucide-react';
import {
  isConceptoExtraordinario,
  type BackendConceptoObra,
} from '../../../services/obras.service';
import type { BackendUnidadMedida } from '../../../services/admin.service';
import { formatMXN, getFileDisplayName } from '../../../utils/formatters';

export interface CatalogoPartidaGroup {
  partida: string;
  items: BackendConceptoObra[];
  subtotal: number;
  incidenciaPct: number;
}

interface CatalogoPartidasTableProps {
  loading: boolean;
  idObraNum: number | null;
  groupedByPartida: CatalogoPartidaGroup[];
  totalCalculado: number;
  unidadesById: Record<number, BackendUnidadMedida>;
  showActionColumn: boolean;
  downloadingApuId: number | null;
  deletingConceptId?: number | null;
  onDownloadDictamenApu: (concepto: BackendConceptoObra) => void;
  onEditConcept: (concepto: BackendConceptoObra) => void;
  onDeleteConcept?: (concepto: BackendConceptoObra) => void;
  onNavigateSection?: (section: string) => void;
}

/**
 * Tabla de conceptos de obra agrupados por partida, mostrando incidencia porcentual,
 * fechas programadas, descarga de dictamen APU para extraordinarios y acciones de edición/borrado.
 */
export const CatalogoPartidasTable: React.FC<CatalogoPartidasTableProps> = ({
  loading,
  idObraNum,
  groupedByPartida,
  totalCalculado,
  unidadesById,
  showActionColumn,
  downloadingApuId,
  deletingConceptId = null,
  onDownloadDictamenApu,
  onEditConcept,
  onDeleteConcept,
  onNavigateSection,
}) => {
  return (
    <div className="bg-surface border border-line rounded-xl overflow-hidden">
      {loading ? (
        <div className="p-10 flex flex-col items-center justify-center gap-2 text-xs text-fg-muted">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          <span>Cargando catálogo de conceptos...</span>
        </div>
      ) : !idObraNum ? (
        <div className="p-10 text-center text-xs text-fg-muted">
          Selecciona una obra en &quot;Mis Obras&quot; para consultar su catálogo de conceptos.
        </div>
      ) : groupedByPartida.length === 0 ? (
        <div className="p-10 text-center text-xs text-fg-muted">
          No hay conceptos registrados o que coincidan con los filtros actuales.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-240 text-xs">
            <thead>
              <tr className="bg-canvas text-[10px] font-semibold uppercase text-fg-muted border-b border-line">
                <th className="py-3 px-4">Clave</th>
                <th className="py-3 px-3">Concepto / Subpartida</th>
                <th className="py-3 px-2">Fechas Programadas</th>
                <th className="py-3 px-2">Unidad</th>
                <th className="py-3 px-2 text-right">Cantidad (+Adic.)</th>
                <th className="py-3 px-2 text-right">P.U.</th>
                <th className="py-3 px-3 text-right">Importe</th>
                <th className="py-3 px-3 text-right">%</th>
                {showActionColumn && <th className="py-3 px-4 text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {groupedByPartida.map(({ partida, items, subtotal, incidenciaPct }) => (
                <React.Fragment key={partida}>
                  <tr className="bg-subtle/70">
                    <td
                      colSpan={6}
                      className="py-2 px-4 text-[11px] font-bold uppercase tracking-wide text-fg"
                    >
                      {partida} ({items.length})
                    </td>
                    <td className="py-2 px-3 text-right text-[11px] font-bold text-fg whitespace-nowrap">
                      {formatMXN(subtotal)}
                    </td>
                    <td className="py-2 px-3 text-right text-[11px] font-semibold text-fg-muted">
                      {incidenciaPct.toFixed(1)}%
                    </td>
                    {showActionColumn && <td />}
                  </tr>

                  {items.map((c) => {
                    const cantBase = Number(c.cantidad_presupuestada ?? 0);
                    const cantAdic = Number(c.cantidad_adicional_autorizada ?? 0);
                    const pu = Number(c.precio_unitario ?? 0);
                    const importe = (cantBase + cantAdic) * pu;
                    const pctConcepto =
                      totalCalculado > 0 ? (importe / totalCalculado) * 100 : 0;
                    const isExt = isConceptoExtraordinario(c);
                    const unitLabel =
                      unidadesById[c.id_unidad]?.clave ?? `U#${c.id_unidad}`;

                    return (
                      <tr key={c.id_obra_concepto} className="hover:bg-subtle/50">
                        <td className="py-3 px-4 whitespace-nowrap font-mono font-semibold text-accent align-top">
                          {c.clave_concepto}
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-fg">{c.descripcion}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                                isExt
                                  ? 'bg-warn-bg text-warn-fg'
                                  : 'bg-info-bg text-accent'
                              }`}
                            >
                              {isExt ? 'EXTRAORDINARIO' : 'ORDINARIO'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-fg-muted mt-0.5">
                            <span>Subpartida: {c.subpartida}</span>
                            {c.dictamen_apu_url && (
                              <span className="inline-flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={downloadingApuId === c.id_obra_concepto}
                                  onClick={() => onDownloadDictamenApu(c)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-line-strong bg-canvas hover:border-brand text-accent font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {downloadingApuId === c.id_obra_concepto ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Download className="w-3 h-3" />
                                  )}
                                  <span className="truncate max-w-44">
                                    APU: {getFileDisplayName(c.dictamen_apu_url)}
                                  </span>
                                </button>
                                {onNavigateSection && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigateSection('cierre')}
                                    className="inline-flex items-center gap-1 text-fg-muted hover:text-accent hover:underline cursor-pointer"
                                  >
                                    <FolderOpen className="w-3 h-3" />
                                    <span>Ver en Documentos</span>
                                  </button>
                                )}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-2 whitespace-nowrap align-top">
                          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-fg">
                            <Calendar className="w-3 h-3 text-accent shrink-0" />
                            <span>{c.fecha_inicio_programada ?? 'Sin inicio'}</span>
                          </div>
                          <div className="text-[10px] text-fg-muted pl-4">
                            al {c.fecha_fin_programada ?? 'Sin fin'}
                          </div>
                        </td>

                        <td className="py-3 px-2 text-fg-muted align-top">{unitLabel}</td>

                        <td className="py-3 px-2 text-right whitespace-nowrap align-top">
                          <span>{cantBase.toLocaleString('es-MX')}</span>
                          {cantAdic > 0 && (
                            <span className="ml-1 text-[10px] font-semibold text-ok-fg">
                              (+{cantAdic.toLocaleString('es-MX')})
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-2 text-right whitespace-nowrap font-medium text-fg align-top">
                          {formatMXN(pu)}
                        </td>

                        <td className="py-3 px-3 text-right font-semibold whitespace-nowrap align-top">
                          {formatMXN(importe)}
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap text-fg-muted align-top">
                          {pctConcepto.toFixed(1)}%
                        </td>

                        {showActionColumn && (
                          <td className="py-3 px-4 text-right align-top whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onEditConcept(c)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-line-strong hover:border-brand text-[11px] font-medium text-fg-soft cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Editar</span>
                              </button>
                              {!isExt && onDeleteConcept && (
                                <button
                                  type="button"
                                  disabled={deletingConceptId === c.id_obra_concepto}
                                  onClick={() => onDeleteConcept(c)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-danger-line bg-danger-bg/60 hover:bg-danger-bg text-[11px] font-medium text-danger-fg cursor-pointer disabled:opacity-50"
                                >
                                  {deletingConceptId === c.id_obra_concepto ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3 h-3" />
                                  )}
                                  <span>Eliminar</span>
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
