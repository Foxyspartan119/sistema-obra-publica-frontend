import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2, ShieldAlert, X } from 'lucide-react';
import { adminService } from '../../services/admin.service';
import { useToast } from '../common/ToastProvider';
import type { AdminUserItem } from './CreateUserModal';

interface ResetPasswordModalProps {
  user: AdminUserItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

/**
 * Modal de restablecimiento de contraseña administrativa mediante PATCH /usuarios/{id}.
 */
export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  user,
  onClose,
  onSuccess,
}) => {
  const { notifySuccess, notifyError } = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) return;
    setPassword('');
    setConfirm('');
    setFieldErrors({});
    setSubmitError(null);
  }, [user]);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const errs: Record<string, string> = {};
    if (password.length < 8) {
      errs.password = 'La nueva contraseña debe tener al menos 8 caracteres.';
    }
    if (!confirm) {
      errs.confirm = 'Confirma la nueva contraseña.';
    } else if (confirm !== password) {
      errs.confirm = 'Las contraseñas no coinciden.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      await adminService.updateUsuario(user.id, { password });
      const msg = `Contraseña restablecida correctamente para ${user.nombre}.`;
      notifySuccess('Restablecer contraseña', msg);
      onSuccess(msg);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo restablecer la contraseña del usuario.';
      setSubmitError(msg);
      notifyError('Restablecer contraseña', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={() => !submitting && onClose()}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-line rounded-xl max-w-md w-full p-5 shadow-xl space-y-3.5 text-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-accent shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-fg">Restablecer contraseña</h3>
              <p className="text-[11px] text-fg-muted">
                {user.nombre} · {user.correo}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Cerrar"
            className="text-fg-muted hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-fg-soft mb-1">
            Nueva contraseña (mín. 8 caracteres) *
          </label>
          <input
            type="password"
            autoComplete="new-password"
            disabled={submitting}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setFieldErrors((p) => ({ ...p, password: '' }));
            }}
            placeholder="Ingresa la nueva contraseña"
            className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
          />
          {fieldErrors.password && (
            <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.password}</p>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-medium text-fg-soft mb-1">
            Confirmar nueva contraseña *
          </label>
          <input
            type="password"
            autoComplete="new-password"
            disabled={submitting}
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setFieldErrors((p) => ({ ...p, confirm: '' }));
            }}
            placeholder="Repite la nueva contraseña"
            className="w-full px-3 py-2 rounded-lg border border-line-strong bg-canvas"
          />
          {fieldErrors.confirm && (
            <p className="text-[11px] text-danger-fg mt-1">{fieldErrors.confirm}</p>
          )}
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-2.5 rounded-lg bg-danger-bg border border-danger-line text-danger-fg"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-line-strong font-medium cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{submitting ? 'Guardando...' : 'Actualizar contraseña'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
