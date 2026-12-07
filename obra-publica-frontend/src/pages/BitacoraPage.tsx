import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ClipboardCheck,
  FlaskConical,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useObra } from '../context/ObraContext';
import { OPERATIONAL_SIGNER_ROLES } from '../types/obra.types';
import { SatFirmaModal, type SatFirmaPayload } from '../components/common/SatFirmaModal';
import { BitacoraNotaModal } from '../components/obra/BitacoraNotaModal';
import { BitacoraNotasTab } from '../components/obra/bitacora/BitacoraNotasTab';
import { BitacoraReportesTab } from '../components/obra/bitacora/BitacoraReportesTab';
import { BitacoraCalidadTab } from '../components/obra/bitacora/BitacoraCalidadTab';
import { useToast } from '../components/common/ToastProvider';
import {
  bitacoraService,
  type BackendBitacoraNota,
  type BackendPruebaCalidad,
  type BackendReporteDiario,
} from '../services/bitacora.service';
import {
  adminService,
  type BackendTipoEnsayo,
  type BackendTipoNotaBitacora,
} from '../services/admin.service';
import { obrasService, type BackendConceptoObra } from '../services/obras.service';
import { triggerBlobDownload } from '../utils/formatters';

type SubTabId = 'notas' | 'reportes' | 'calidad';
const PAGE_SIZE = 20;

type SatSignTarget =
  | { kind: 'NOTA'; nota: BackendBitacoraNota }
  | { kind: 'REPORTE'; reporte: BackendReporteDiario };

interface BitacoraPageProps {
  onNavigateSection?: (section: string) => void;
}

/**
 * Vista principal de Bitácora Electrónica, Reportes Diarios y Pruebas de Laboratorio.
 * Coordina la carga paginada desde FastAPI, el banner único de alertas de calidad,
 * la descarga segura de evidencias/PDFs y el flujo compartido de firma electrónica SAT.
 */
export const BitacoraPage: React.FC<BitacoraPageProps> = ({ onNavigateSection }) => {
  const { user } = useAuth();
  const { selectedObra, hasSelectedObra } = useObra();
  const { notifySuccess, notifyError } = useToast();

  const idObraNum = useMemo(() => {
    const id = selectedObra.idObra ?? Number(selectedObra.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  }, [selectedObra.id, selectedObra.idObra]);

  const isOperationalRole =
    user !== null && (OPERATIONAL_SIGNER_ROLES as readonly string[]).includes(user.rol);
  const isSupervisor = user?.rol === 'SUPERVISOR';
  const isDirectivo = user?.rol === 'DIRECTIVO';

  const [subTab, setSubTab] = useState<SubTabId>('notas');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingDocKey, setDownloadingDocKey] = useState<string | null>(null);

  // Catálogos auxiliares y colecciones principales
  const [tiposNota, setTiposNota] = useState<BackendTipoNotaBitacora[]>([]);
  const [tiposEnsayo, setTiposEnsayo] = useState<BackendTipoEnsayo[]>([]);
  const [conceptos, setConceptos] = useState<BackendConceptoObra[]>([]);
  const [notas, setNotas] = useState<BackendBitacoraNota[]>([]);
  const [reportes, setReportes] = useState<BackendReporteDiario[]>([]);
  const [pruebas, setPruebas] = useState<BackendPruebaCalidad[]>([]);

  // Paginación independiente por pestaña y modales compartidos
  const [notasPage, setNotasPage] = useState(1);
  const [reportesPage, setReportesPage] = useState(1);
  const [showNotaModal, setShowNotaModal] = useState(false);
  const [editingNota, setEditingNota] = useState<BackendBitacoraNota | null>(null);
  const [satTarget, setSatTarget] = useState<SatSignTarget | null>(null);

  /** Consulta en paralelo notas, reportes diarios, pruebas de calidad y catálogos de la obra activa. */
  const loadAllBitacoraData = useCallback(async () => {
    if (!idObraNum) {
      setNotas([]);
      setReportes([]);
      setPruebas([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const [notasRes, reportesRes, pruebasRes, tiposNotaRes, tiposEnsayoRes, conceptosRes] =
        await Promise.all([
          bitacoraService.listNotas(idObraNum, (notasPage - 1) * PAGE_SIZE, PAGE_SIZE),
          bitacoraService.listReportesDiarios(
            idObraNum,
            (reportesPage - 1) * PAGE_SIZE,
            PAGE_SIZE
          ),
          bitacoraService.listPruebasCalidad(idObraNum).catch(() => [] as BackendPruebaCalidad[]),
          adminService
            .listTiposNotaBitacora()
            .catch(() => [] as BackendTipoNotaBitacora[]),
          adminService.listTiposEnsayo().catch(() => [] as BackendTipoEnsayo[]),
          obrasService.listConceptosObra(idObraNum).catch(() => [] as BackendConceptoObra[]),
        ]);

      setNotas(notasRes);
      setReportes(reportesRes);
      setPruebas(pruebasRes);
      setTiposNota(tiposNotaRes);
      setTiposEnsayo(tiposEnsayoRes);
      setConceptos(conceptosRes);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la bitácora y reportes diarios desde el servidor.'
      );
    } finally {
      setLoading(false);
    }
  }, [idObraNum, notasPage, reportesPage]);

  useEffect(() => {
    let cancelled = false;
    if (!idObraNum) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setNotas([]);
          setReportes([]);
          setPruebas([]);
          setLoading(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    Promise.all([
      bitacoraService.listNotas(idObraNum, (notasPage - 1) * PAGE_SIZE, PAGE_SIZE),
      bitacoraService.listReportesDiarios(
        idObraNum,
        (reportesPage - 1) * PAGE_SIZE,
        PAGE_SIZE
      ),
      bitacoraService.listPruebasCalidad(idObraNum).catch(() => [] as BackendPruebaCalidad[]),
      adminService.listTiposNotaBitacora().catch(() => [] as BackendTipoNotaBitacora[]),
      adminService.listTiposEnsayo().catch(() => [] as BackendTipoEnsayo[]),
      obrasService.listConceptosObra(idObraNum).catch(() => [] as BackendConceptoObra[]),
    ])
      .then(([notasRes, reportesRes, pruebasRes, tiposNotaRes, tiposEnsayoRes, conceptosRes]) => {
        if (cancelled) return;
        setNotas(notasRes);
        setReportes(reportesRes);
        setPruebas(pruebasRes);
        setTiposNota(tiposNotaRes);
        setTiposEnsayo(tiposEnsayoRes);
        setConceptos(conceptosRes);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar la bitácora y reportes diarios desde el servidor.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idObraNum, notasPage, reportesPage]);

  /**
   * Consolida y deduplica las advertencias de pruebas de laboratorio rechazadas emitidas
   * por el backend en notas y reportes, con respaldo directo desde el listado de pruebas.
   */
  const globalAdvertenciasCalidad = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const n of notas) {
      for (const adv of n.advertencias_calidad) {
        const clean = adv.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          list.push(clean);
        }
      }
    }
    for (const r of reportes) {
      for (const adv of r.advertencias_calidad) {
        const clean = adv.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          list.push(clean);
        }
      }
    }
    if (list.length === 0) {
      const rechazadas = pruebas.filter(
        (p) => (p.clave_dictamen ?? '').toUpperCase() === 'RECHAZADO'
      );
      if (rechazadas.length > 0) {
        list.push(
          `Existen ${rechazadas.length} prueba(s) de laboratorio con dictamen RECHAZADO en esta obra.`
        );
      }
    }
    return list;
  }, [notas, reportes, pruebas]);

  /** Estampa la firma electrónica SAT sobre la nota de bitácora o reporte diario seleccionado. */
  const handleConfirmSatFirma = async (payload: SatFirmaPayload) => {
    if (!satTarget) return;

    if (satTarget.kind === 'NOTA') {
      const signed = await bitacoraService.firmarNota(satTarget.nota.id_nota, {
        correo_confirmacion: payload.correo_confirmacion,
        password_confirmacion: payload.password_confirmacion,
      });
      notifySuccess(
        'Firmar nota de bitácora',
        `Firma SAT estampada en Nota N.º ${signed.consecutivo_nota} (${signed.firmas.length}/3 firmas).`
      );
    } else if (satTarget.kind === 'REPORTE') {
      const signed = await bitacoraService.firmarReporteDiario(satTarget.reporte.id_reporte, {
        correo_confirmacion: payload.correo_confirmacion,
        password_confirmacion: payload.password_confirmacion,
      });
      notifySuccess(
        'Firmar reporte diario',
        `Reporte del ${signed.fecha_reporte} sellado con firma electrónica SAT.`
      );
    }

    setSatTarget(null);
    await loadAllBitacoraData();
  };

  /** Descarga en binario una evidencia fotográfica o un reporte PDF de prueba de laboratorio. */
  const handleDownloadBitacoraFile = async (
    categoria: 'EVIDENCIA' | 'PRUEBA_CALIDAD',
    idDocumento: number,
    fallbackName: string
  ) => {
    if (!idObraNum) return;
    const key = `${categoria}-${idDocumento}`;
    setDownloadingDocKey(key);
    try {
      const { blob, fileName } = await obrasService.downloadDocumentoObra(
        idObraNum,
        categoria,
        idDocumento
      );
      const resolvedName = fileName || fallbackName;
      triggerBlobDownload(blob, resolvedName);
      notifySuccess('Descargar archivo', `Archivo "${resolvedName}" descargado.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el archivo desde el servidor.';
      setErrorMsg(msg);
      notifyError('Descargar archivo', msg);
    } finally {
      setDownloadingDocKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            {hasSelectedObra
              ? `${selectedObra.nombre} · Bitácora multifirma, Supervisión y Calidad`
              : 'Bitácora, Reportes Diarios y Control de Calidad'}
          </p>
          <h1 className="text-2xl font-normal text-fg tracking-tight mt-0.5">
            Bitácora electrónica, Reportes y Calidad
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAllBitacoraData()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line-strong bg-surface hover:border-brand text-xs font-medium text-fg-soft cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          {subTab === 'notas' && isOperationalRole && !isDirectivo && (
            <button
              type="button"
              disabled={!idObraNum}
              onClick={() => {
                setEditingNota(null);
                setShowNotaModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva nota de bitácora</span>
            </button>
          )}
        </div>
      </div>

      {/* Banner global único de advertencias de pruebas de laboratorio rechazadas */}
      {globalAdvertenciasCalidad.length > 0 && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-warn-bg/70 border border-warn-line text-warn-fg flex items-start gap-2.5 text-xs"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Advertencia de pruebas de laboratorio rechazadas en la obra:
            </p>
            <ul className="list-disc pl-4 text-[11px] space-y-0.5">
              {globalAdvertenciasCalidad.map((adv, idx) => (
                <li key={idx}>{adv}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Pestañas internas */}
      <div className="border-b border-line flex items-center gap-5 overflow-x-auto text-xs">
        <button
          type="button"
          onClick={() => setSubTab('notas')}
          className={`inline-flex items-center gap-1.5 pb-3 border-b-2 whitespace-nowrap font-semibold cursor-pointer ${
            subTab === 'notas'
              ? 'border-brand text-accent'
              : 'border-transparent text-fg-muted hover:text-fg'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Bitácora multifirma ({notas.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('reportes')}
          className={`inline-flex items-center gap-1.5 pb-3 border-b-2 whitespace-nowrap font-semibold cursor-pointer ${
            subTab === 'reportes'
              ? 'border-brand text-accent'
              : 'border-transparent text-fg-muted hover:text-fg'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>Reportes Diarios ({reportes.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('calidad')}
          className={`inline-flex items-center gap-1.5 pb-3 border-b-2 whitespace-nowrap font-semibold cursor-pointer ${
            subTab === 'calidad'
              ? 'border-brand text-accent'
              : 'border-transparent text-fg-muted hover:text-fg'
          }`}
        >
          <FlaskConical className="w-4 h-4" />
          <span>Pruebas de Laboratorio ({pruebas.length})</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 p-3 rounded-lg bg-danger-bg border border-danger-line text-danger-fg text-xs"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* TAB 1: BITÁCORA ELECTRÓNICA MULTIFIRMA */}
      {subTab === 'notas' && (
        <BitacoraNotasTab
          loading={loading}
          idObraNum={idObraNum}
          notas={notas}
          notasPage={notasPage}
          pageSize={PAGE_SIZE}
          currentUserId={user?.id ?? null}
          isOperationalRole={isOperationalRole}
          isDirectivo={isDirectivo}
          downloadingDocKey={downloadingDocKey}
          onEditNota={(nota) => {
            setEditingNota(nota);
            setShowNotaModal(true);
          }}
          onSignNota={(nota) => setSatTarget({ kind: 'NOTA', nota })}
          onDownloadEvidencia={(idEvidencia, fallbackName) =>
            void handleDownloadBitacoraFile('EVIDENCIA', idEvidencia, fallbackName)
          }
          onNavigateSection={onNavigateSection}
          onPrevPage={() => {
            setLoading(true);
            setNotasPage((p) => Math.max(1, p - 1));
          }}
          onNextPage={() => {
            setLoading(true);
            setNotasPage((p) => p + 1);
          }}
        />
      )}

      {/* TAB 2: REPORTES DIARIOS DE SUPERVISIÓN */}
      {subTab === 'reportes' && (
        <BitacoraReportesTab
          idObraNum={idObraNum}
          reportes={reportes}
          reportesPage={reportesPage}
          pageSize={PAGE_SIZE}
          loading={loading}
          isSupervisor={isSupervisor}
          isOperationalRole={isOperationalRole}
          isDirectivo={isDirectivo}
          downloadingDocKey={downloadingDocKey}
          onSignReporte={(reporte) => setSatTarget({ kind: 'REPORTE', reporte })}
          onDownloadEvidencia={(idEvidencia, fallbackName) =>
            void handleDownloadBitacoraFile('EVIDENCIA', idEvidencia, fallbackName)
          }
          onError={setErrorMsg}
          onDataChanged={loadAllBitacoraData}
          onNavigateSection={onNavigateSection}
          onPrevPage={() => {
            setLoading(true);
            setReportesPage((p) => Math.max(1, p - 1));
          }}
          onNextPage={() => {
            setLoading(true);
            setReportesPage((p) => p + 1);
          }}
        />
      )}

      {/* TAB 3: CONTROL DE CALIDAD Y PRUEBAS DE LABORATORIO */}
      {subTab === 'calidad' && (
        <BitacoraCalidadTab
          idObraNum={idObraNum}
          isSupervisor={isSupervisor}
          pruebas={pruebas}
          conceptos={conceptos}
          tiposEnsayo={tiposEnsayo}
          downloadingDocKey={downloadingDocKey}
          onDownloadPruebaPdf={(idPrueba, fallbackName) =>
            void handleDownloadBitacoraFile('PRUEBA_CALIDAD', idPrueba, fallbackName)
          }
          onError={setErrorMsg}
          onDataChanged={loadAllBitacoraData}
          onNavigateSection={onNavigateSection}
        />
      )}

      {/* Modal Nota de Bitácora */}
      {idObraNum && (
        <BitacoraNotaModal
          open={showNotaModal}
          idObra={idObraNum}
          tiposNota={tiposNota}
          conceptos={conceptos}
          editingNota={editingNota}
          onClose={() => {
            setShowNotaModal(false);
            setEditingNota(null);
          }}
          onSaved={() => void loadAllBitacoraData()}
        />
      )}

      {/* Modal Firma SAT (Notas y Reportes Diarios) */}
      <SatFirmaModal
        open={satTarget !== null}
        title={
          satTarget?.kind === 'NOTA'
            ? `Estampar firma SAT en Nota N.º ${satTarget.nota.consecutivo_nota}`
            : satTarget?.kind === 'REPORTE'
            ? `Firmar Reporte Diario del ${satTarget.reporte.fecha_reporte}`
            : ''
        }
        description={
          satTarget?.kind === 'NOTA'
            ? 'Al estampar tu firma electrónica SAT la nota quedará registrada de manera inmutable bajo tu identidad.'
            : 'Al firmar el reporte diario el avance físico reportado quedará consolidado oficialmente en la obra.'
        }
        summaryItems={
          satTarget?.kind === 'NOTA'
            ? [
                { label: 'Nota', value: `N.º ${satTarget.nota.consecutivo_nota}` },
                { label: 'Asunto', value: satTarget.nota.asunto },
                { label: 'Firmas previas', value: `${satTarget.nota.firmas.length}/3` },
              ]
            : satTarget?.kind === 'REPORTE'
            ? [
                { label: 'Fecha', value: satTarget.reporte.fecha_reporte },
                {
                  label: 'Avance físico reportado',
                  value: `${satTarget.reporte.porcentaje_avance_reportado ?? 0}%`,
                },
                { label: 'Clima', value: satTarget.reporte.clima ?? 'Sin dato' },
              ]
            : []
        }
        warningMessages={
          satTarget?.kind === 'NOTA'
            ? satTarget.nota.advertencias_calidad
            : satTarget?.kind === 'REPORTE'
            ? satTarget.reporte.advertencias_calidad
            : []
        }
        confirmLabel="Confirmar y firmar (SAT)"
        onCancel={() => setSatTarget(null)}
        onSign={handleConfirmSatFirma}
      />
    </div>
  );
};
