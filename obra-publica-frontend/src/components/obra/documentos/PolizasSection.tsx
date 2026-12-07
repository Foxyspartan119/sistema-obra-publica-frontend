import type React from 'react';
import { Pencil, Plus, Shield, Trash2 } from 'lucide-react';
import type { PolizaFianza, TipoPolizaFianza } from '../../../types/obra.types';
import { StatusBadge } from '../../common/StatusBadge';
import { formatMXN } from '../../../utils/formatters';

const POLIZA_TYPES: readonly {
  id: TipoPolizaFianza;
  label: string;
  desc: string;
}[] = [
  {
    id: 'ANTICIPO',
    label: 'Anticipo',
    desc: 'Garantiza la correcta inversión y amortización del 100% del anticipo.',
  },
  {
    id: 'CUMPLIMIENTO',
    label: 'Cumplimiento',
    desc: 'Garantiza el cumplimiento de todas las obligaciones del contrato (10%).',
  },
  {
    id: 'VICIOS_OCULTOS',
    label: 'Vicios Ocultos',
    desc: 'Garantiza defectos, vicios ocultos y calidad por 12 meses post-recepción.',
  },
];

interface PolizasSectionProps {
  selectedPolizas: PolizaFianza[];
  canManageLegal: boolean;
  onNewPoliza: (presetTipo: TipoPolizaFianza) => void;
  onEditPoliza: (pol: PolizaFianza) => void;
  onDeletePoliza: (polizaId: string) => void;
}

/**
 * Sección de Pólizas de Fianza (Anticipo, Cumplimiento y Vicios Ocultos).
 * Muestra el semáforo de cobertura normativa de las 3 garantías obligatorias y su tabla de detalle.
 */
export const PolizasSection: React.FC<PolizasSectionProps> = ({
  selectedPolizas,
  canManageLegal,
  onNewPoliza,
  onEditPoliza,
  onDeletePoliza,
}) => {
  return (
    <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-fg">
              Pólizas de Fianza ({selectedPolizas.length})
            </h2>
            <p className="text-[11px] text-fg-muted">
              Control normativo de garantías: Anticipo, Cumplimiento y Vicios Ocultos.
            </p>
          </div>
        </div>

        {canManageLegal && (
          <button
            type="button"
            onClick={() => onNewPoliza('ANTICIPO')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar póliza</span>
          </button>
        )}
      </div>

      {/* Cobertura de los 3 tipos normativos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {POLIZA_TYPES.map((pt) => {
          const registered = selectedPolizas.find((p) => p.tipo === pt.id);
          return (
            <div
              key={pt.id}
              className={`p-3.5 rounded-lg border flex flex-col justify-between gap-2 ${
                registered
                  ? 'bg-ok-bg/40 border-ok-line'
                  : 'bg-warn-bg/40 border-warn-line'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-fg">{pt.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      registered
                        ? 'bg-ok-bg text-ok-fg'
                        : 'bg-warn-bg text-warn-fg'
                    }`}
                  >
                    {registered ? registered.estatus : 'PENDIENTE'}
                  </span>
                </div>
                <p className="text-[11px] text-fg-muted">{pt.desc}</p>
              </div>

              {registered ? (
                <div className="text-[11px] pt-2 border-t border-line/60 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-fg-soft truncate">
                      {registered.numero_poliza}
                    </span>
                    <strong className="text-fg shrink-0">
                      {formatMXN(registered.monto_asegurado)}
                    </strong>
                  </div>
                  <p className="text-[10px] text-fg-muted">
                    Emisión: <strong>{registered.fecha_emision}</strong> · Vence:{' '}
                    {registered.fecha_vencimiento}
                  </p>
                </div>
              ) : (
                canManageLegal && (
                  <button
                    type="button"
                    onClick={() => onNewPoliza(pt.id)}
                    className="self-start text-[11px] font-semibold text-accent hover:underline cursor-pointer pt-1"
                  >
                    + Registrar fianza de {pt.label}
                  </button>
                )
              )}
            </div>
          );
        })}
      </div>

      {/* Listado detallado de pólizas */}
      {selectedPolizas.length > 0 && (
        <div className="overflow-x-auto border border-line rounded-lg">
          <table className="w-full text-left border-collapse min-w-180 text-xs">
            <thead>
              <tr className="bg-canvas text-[10px] uppercase text-fg-muted border-b border-line">
                <th className="py-2.5 px-3">Tipo</th>
                <th className="py-2.5 px-3">N.º Póliza / Afianzadora</th>
                <th className="py-2.5 px-3 text-right">Monto Asegurado</th>
                <th className="py-2.5 px-3">Fecha emisión</th>
                <th className="py-2.5 px-3">Vencimiento</th>
                <th className="py-2.5 px-3">Estatus</th>
                {canManageLegal && <th className="py-2.5 px-3 text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {selectedPolizas.map((pol) => (
                <tr key={pol.id} className="hover:bg-subtle/50">
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded bg-info-bg text-accent text-[10px] font-semibold">
                      {pol.tipo}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <p className="font-semibold text-fg font-mono">{pol.numero_poliza}</p>
                    <p className="text-[11px] text-fg-muted">{pol.afianzadora}</p>
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                    {formatMXN(pol.monto_asegurado)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap font-medium text-fg">
                    {pol.fecha_emision}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-fg-muted">
                    {pol.fecha_vencimiento}
                  </td>
                  <td className="py-2.5 px-3">
                    <StatusBadge
                      status={
                        pol.estatus === 'VIGENTE'
                          ? 'ACTIVO'
                          : pol.estatus === 'POR_VENCER'
                          ? 'OBSERVADA'
                          : 'RECHAZADA'
                      }
                      label={pol.estatus}
                    />
                  </td>
                  {canManageLegal && (
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditPoliza(pol)}
                          className="p-1.5 rounded border border-line-strong hover:border-brand text-fg-soft cursor-pointer"
                          aria-label={`Editar póliza ${pol.numero_poliza}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePoliza(pol.id)}
                          className="p-1.5 rounded border border-line-strong hover:border-danger-solid text-fg-muted hover:text-danger-fg cursor-pointer"
                          aria-label={`Eliminar póliza ${pol.numero_poliza}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
