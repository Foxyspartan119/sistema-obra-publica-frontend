import React, { useState } from 'react';
import { Loader2, MailCheck, Plus } from 'lucide-react';
import type { ContratistaRecord } from '../../types/obra.types';
import {
  adminService,
  type BackendCorreoAutorizado,
} from '../../services/admin.service';
import { StatusBadge } from '../common/StatusBadge';
import { useToast } from '../common/ToastProvider';

interface AdminCorreosAutorizadosSectionProps {
  correosAutorizados: BackendCorreoAutorizado[];
  contratistas: ContratistaRecord[];
  onCorreosUpdated: (updated: BackendCorreoAutorizado[]) => void;
  onFeedback: (type: 'success' | 'error', message: string) => void;
}

/**
 * Administra el diccionario de dominios y correos autorizados (RNF-SEG-06).
 * Determina qué correos institucionales o de empresas contratistas pueden registrarse.
 */
export const AdminCorreosAutorizadosSection: React.FC<
  AdminCorreosAutorizadosSectionProps
> = ({ correosAutorizados, contratistas, onCorreosUpdated, onFeedback }) => {
  const { notifySuccess, notifyError } = useToast();
  const [correoTipo, setCorreoTipo] = useState<'DOMINIO' | 'CORREO'>('DOMINIO');
  const [correoValor, setCorreoValor] = useState('');
  const [correoContratistaId, setCorreoContratistaId] = useState('');
  const [correoFieldError, setCorreoFieldError] = useState<string | null>(null);
  const [savingCorreo, setSavingCorreo] = useState(false);

  const handleAddCorreoAutorizado = async (e: React.FormEvent) => {
    e.preventDefault();
    setCorreoFieldError(null);

    const val = correoValor.trim().toLowerCase();
    if (!val) {
      setCorreoFieldError('Captura un dominio (ej. @obra.gob.mx) o correo autorizado.');
      return;
    }
    if (correoTipo === 'CORREO' && !val.includes('@')) {
      setCorreoFieldError('Captura un correo electrónico completo válido.');
      return;
    }

    setSavingCorreo(true);
    try {
      await adminService.createCorreoAutorizado({
        tipo_registro: correoTipo,
        valor: correoTipo === 'DOMINIO' && !val.startsWith('@') ? `@${val}` : val,
        id_contratista: correoContratistaId ? Number(correoContratistaId) : null,
      });
      setCorreoValor('');
      setCorreoContratistaId('');
      const msg = 'Entrada registrada en el diccionario de correos autorizados.';
      onFeedback('success', msg);
      notifySuccess('Autorizar correo o dominio', msg);
      const updatedList = await adminService.listCorreosAutorizados({ solo_activos: false });
      onCorreosUpdated(updatedList);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo registrar el correo o dominio autorizado.';
      onFeedback('error', msg);
      notifyError('Autorizar correo o dominio', msg);
    } finally {
      setSavingCorreo(false);
    }
  };

  const handleDesactivarCorreo = async (idCorreo: number) => {
    try {
      await adminService.desactivarCorreoAutorizado(idCorreo);
      const msg = 'Entrada del diccionario de correos desactivada lógicamente.';
      onFeedback('success', msg);
      notifySuccess('Desactivar correo autorizado', msg);
      const updatedList = await adminService.listCorreosAutorizados({ solo_activos: false });
      onCorreosUpdated(updatedList);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo desactivar la entrada del diccionario de correos.';
      onFeedback('error', msg);
      notifyError('Desactivar correo autorizado', msg);
    }
  };

  return (
    <div className="bg-surface rounded-xl border border-line p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MailCheck className="w-4 h-4 text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-fg">
              Diccionario de correos y dominios autorizados
            </h2>
            <p className="text-[11px] text-fg-muted">
              Controla qué dominios institucionales o de contratistas pueden darse de alta en el sistema.
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-md bg-info-bg text-accent text-[11px] font-semibold">
          {correosAutorizados.length} registro(s)
        </span>
      </div>

      <form
        onSubmit={(e) => void handleAddCorreoAutorizado(e)}
        className="grid grid-cols-1 md:grid-cols-4 gap-3"
      >
        <select
          value={correoTipo}
          disabled={savingCorreo}
          onChange={(e) => setCorreoTipo(e.target.value as 'DOMINIO' | 'CORREO')}
          className="px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
        >
          <option value="DOMINIO">Tipo: DOMINIO</option>
          <option value="CORREO">Tipo: CORREO</option>
        </select>

        <div>
          <input
            type="text"
            disabled={savingCorreo}
            value={correoValor}
            onChange={(e) => {
              setCorreoValor(e.target.value);
              setCorreoFieldError(null);
            }}
            placeholder={
              correoTipo === 'DOMINIO'
                ? 'Ej. @obra.gob.mx'
                : 'Ej. usuario@contratista.mx'
            }
            className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
          />
          {correoFieldError && (
            <p className="text-[11px] text-danger-fg mt-1">{correoFieldError}</p>
          )}
        </div>

        <select
          value={correoContratistaId}
          disabled={savingCorreo}
          onChange={(e) => setCorreoContratistaId(e.target.value)}
          className="px-3 py-2 rounded-lg border border-line-strong bg-canvas cursor-pointer"
        >
          <option value="">Alcance: Institucional interno</option>
          {contratistas.map((c) => (
            <option key={c.id} value={c.id}>
              Contratista: {c.razon_social}
            </option>
          ))}
        </select>

        <button
          type="submit"
          disabled={savingCorreo}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
        >
          {savingCorreo ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          <span>Autorizar</span>
        </button>
      </form>

      {correosAutorizados.length === 0 ? (
        <div className="p-4 text-center text-fg-muted border border-line rounded-lg">
          No hay correos o dominios registrados en el diccionario.
        </div>
      ) : (
        <div className="border border-line rounded-lg divide-y divide-line">
          {correosAutorizados.map((item) => {
            const ctr = item.id_contratista
              ? contratistas.find((c) => c.id === String(item.id_contratista))
              : null;
            return (
              <div
                key={item.id_correo_autorizado}
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-subtle font-mono text-[10px] font-semibold text-fg-soft">
                    {item.tipo_registro}
                  </span>
                  <span className="font-mono font-semibold text-fg">{item.valor}</span>
                  <span className="text-[11px] text-fg-muted">
                    · {ctr ? ctr.razon_social : 'Institucional interno'}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <StatusBadge status={item.activo ? 'ACTIVO' : 'SUSPENDIDO'} />
                  {item.activo && (
                    <button
                      type="button"
                      onClick={() => void handleDesactivarCorreo(item.id_correo_autorizado)}
                      className="px-2.5 py-1 rounded-lg border border-line-strong hover:border-danger-line hover:text-danger-fg text-[11px] font-medium cursor-pointer"
                    >
                      Desactivar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
