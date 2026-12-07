import React from 'react';
import { Info } from 'lucide-react';
import type { BackendAuditoriaLog } from '../../services/admin.service';
import type { AdminUserItem } from './CreateUserModal';

interface AdminAuditPreviewCardProps {
  auditPreview: BackendAuditoriaLog[];
  usersById: Record<number, AdminUserItem>;
  obrasById: Record<number, string>;
  onViewAllLogs: () => void;
}

/**
 * Tarjeta resumida de los últimos eventos inmutables de auditoría institucional.
 */
export const AdminAuditPreviewCard: React.FC<AdminAuditPreviewCardProps> = ({
  auditPreview,
  usersById,
  obrasById,
  onViewAllLogs,
}) => {
  return (
    <div className="bg-surface rounded-xl border border-line p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-fg">
          Vista previa de trazabilidad / logs
        </h3>
        <button
          type="button"
          onClick={onViewAllLogs}
          className="px-2.5 py-1 rounded-md bg-info-bg text-accent text-[11px] font-semibold hover:underline cursor-pointer"
        >
          Ver bitácora completa
        </button>
      </div>

      {auditPreview.length === 0 ? (
        <p className="text-xs text-fg-muted py-2">
          Aún no hay eventos de auditoría registrados.
        </p>
      ) : (
        <div className="divide-y divide-line text-xs">
          {auditPreview.map((entry) => {
            const actor = usersById[entry.id_usuario];
            return (
              <div
                key={entry.id_log}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4"
              >
                <span className="w-44 font-mono text-[11px] text-fg-muted shrink-0">
                  {entry.fecha_inicio.replace('T', ' ').slice(0, 19)} UTC
                </span>
                <span className="w-44 font-medium text-fg shrink-0 truncate">
                  {actor ? actor.nombre : `Usuario #${entry.id_usuario}`}
                </span>
                <span className="min-w-28 font-mono text-[11px] text-accent shrink-0">
                  {entry.accion_nombre || `ACCIÓN #${entry.id_accion}`}
                </span>
                <span className="flex-1 text-fg-muted font-mono text-[11px] truncate">
                  IP: {entry.ip_origen ?? '—'}
                  {entry.id_obra
                    ? ` · ${obrasById[entry.id_obra] ?? 'Obra registrada'}`
                    : ' · GLOBAL'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="pt-1 flex items-center gap-1.5 text-[11px] text-fg-muted">
        <Info className="w-3.5 h-3.5 shrink-0" />
        <span>
          Esta vista muestra los registros inmutables más recientes de la bitácora de auditoría institucional.
        </span>
      </div>
    </div>
  );
};
