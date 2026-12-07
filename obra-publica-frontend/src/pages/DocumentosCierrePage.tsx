import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileSignature, Pencil, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useObra } from '../context/ObraContext';
import type { PolizaFianza, TipoPolizaFianza } from '../types/obra.types';
import { StatusBadge } from '../components/common/StatusBadge';
import { CierreObraPanel } from '../components/obra/CierreObraPanel';
import { ContratoModal } from '../components/obra/documentos/ContratoModal';
import { PolizaModal, type PolizaModalMode } from '../components/obra/documentos/PolizaModal';
import { PolizasSection } from '../components/obra/documentos/PolizasSection';
import { ExpedientePrevioSection } from '../components/obra/documentos/ExpedientePrevioSection';
import { ExpedienteDocumentalSection } from '../components/obra/documentos/ExpedienteDocumentalSection';
import { obrasService, type BackendDocumentoObra } from '../services/obras.service';
import { formatMXN } from '../utils/formatters';

/**
 * Vista de Documentos, Contrato, Fianzas y Finiquito de la obra activa.
 * Compone las secciones legales y documentales (contrato, pólizas, expediente previo,
 * cierre de obra y expediente documental consolidado) manteniendo sincronizado el listado oficial.
 */
export const DocumentosCierrePage: React.FC = () => {
  const { user } = useAuth();
  const {
    selectedObra,
    contratistas,
    selectedContrato,
    selectedPolizas,
    deletePolizaForSelectedObra,
  } = useObra();

  const idObraNum = useMemo(() => {
    const id = selectedObra.idObra ?? Number(selectedObra.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  }, [selectedObra.id, selectedObra.idObra]);

  const [docs, setDocs] = useState<BackendDocumentoObra[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [showContratoModal, setShowContratoModal] = useState(false);
  const [polizaModalMode, setPolizaModalMode] = useState<PolizaModalMode | null>(null);

  const obraFiniquitada = selectedObra.estado === 'FINIQUITADA';
  const isDirectivo = user?.rol === 'DIRECTIVO';
  const canManageLegal =
    (user?.rol === 'ADMINISTRADOR' || user?.rol === 'RESIDENTE') && !obraFiniquitada;

  /** Consulta el expediente documental consolidado de la obra en FastAPI. */
  const loadDocumentos = useCallback(async () => {
    if (!idObraNum) {
      setDocs([]);
      setLoadingDocs(false);
      return;
    }
    setLoadingDocs(true);
    setDocsError(null);
    try {
      const list = await obrasService.listDocumentosObra(idObraNum);
      setDocs(list);
    } catch (err) {
      setDocsError(
        err instanceof Error
          ? err.message
          : 'No se pudo consultar el expediente documental de la obra.'
      );
    } finally {
      setLoadingDocs(false);
    }
  }, [idObraNum]);

  useEffect(() => {
    let cancelled = false;
    if (!idObraNum) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setDocs([]);
          setLoadingDocs(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    obrasService
      .listDocumentosObra(idObraNum)
      .then((list) => {
        if (!cancelled) {
          setDocs(list);
          setDocsError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDocsError(
            err instanceof Error
              ? err.message
              : 'No se pudo consultar el expediente documental de la obra.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDocs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idObraNum]);

  const contratistaActual = contratistas.find(
    (c) => c.id === selectedContrato?.id_contratista
  );

  const anticipoPct =
    selectedContrato && selectedContrato.monto_contrato > 0
      ? (selectedContrato.monto_anticipo / selectedContrato.monto_contrato) * 100
      : 0;

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            {selectedObra.nombre} · Contrato {selectedContrato?.numero_contrato ?? selectedObra.contrato} ·
            Expediente contractual, fianzas y cierre
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h1 className="text-2xl font-normal text-fg tracking-tight">
              Documentos, Contrato, Fianzas y Finiquito
            </h1>
            <StatusBadge status={obraFiniquitada ? 'FINIQUITADA' : selectedObra.estado} />
          </div>
        </div>
      </div>

      {feedbackMsg && (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-ok-bg border border-ok-line text-ok-fg text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="underline cursor-pointer shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* SECCIÓN 1: Contrato de Obra Pública (Alta / Edición) */}
      <div className="bg-surface border border-line rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <FileSignature className="w-4 h-4 text-accent" />
            <div>
              <h2 className="text-sm font-semibold text-fg">
                Contrato de Obra Pública
              </h2>
              <p className="text-[11px] text-fg-muted">
                Número de contrato, contratista adjudicado, monto contractual y anticipo otorgado.
              </p>
            </div>
          </div>

          {canManageLegal && (
            <button
              type="button"
              onClick={() => setShowContratoModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
            >
              {selectedContrato ? (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar contrato</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Registrar contrato</span>
                </>
              )}
            </button>
          )}
        </div>

        {selectedContrato ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-canvas border border-line">
                <p className="text-[10px] text-fg-muted uppercase">Número / Fecha de contrato</p>
                <p className="font-semibold text-accent mt-1">{selectedContrato.numero_contrato}</p>
                <p className="text-[10px] text-fg-muted mt-0.5">
                  Fecha: {selectedContrato.fecha_contrato ?? selectedContrato.fecha_firma ?? '—'}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-canvas border border-line sm:col-span-2">
                <p className="text-[10px] text-fg-muted uppercase">
                  Empresa Contratista / Lugar de la obra
                </p>
                <p className="font-semibold text-fg mt-1">
                  {contratistaActual?.razon_social ?? selectedObra.contratista}
                </p>
                <p className="text-[10px] text-fg-muted mt-0.5">
                  {contratistaActual && (
                    <span className="font-mono mr-2">RFC: {contratistaActual.rfc}</span>
                  )}
                  · Lugar: <strong className="text-fg-soft">{selectedObra.ubicacion}</strong>
                </p>
              </div>

              <div className="p-3 rounded-lg bg-canvas border border-line">
                <p className="text-[10px] text-fg-muted uppercase">Monto del contrato</p>
                <p className="font-semibold text-fg mt-1">
                  {formatMXN(selectedContrato.monto_contrato)}
                </p>
                {selectedContrato.adendum && (
                  <p
                    className="text-[10px] text-accent mt-0.5 truncate"
                    title={selectedContrato.adendum}
                  >
                    Adendum: {selectedContrato.adendum}
                  </p>
                )}
              </div>

              <div className="p-3 rounded-lg bg-canvas border border-line">
                <p className="text-[10px] text-fg-muted uppercase">Anticipo total</p>
                <p className="font-semibold text-ok-fg mt-1">
                  {formatMXN(selectedContrato.monto_anticipo)}
                </p>
                <p className="text-[10px] text-fg-muted mt-0.5">
                  {anticipoPct.toFixed(1)}% del contrato
                </p>
              </div>
            </div>

            {/* Tabla de Anticipo por ejercicio fiscal */}
            {selectedContrato.anticipos_por_ejercicio.length > 0 && (
              <div className="border border-line rounded-lg overflow-hidden text-xs">
                <div className="px-3.5 py-2 bg-canvas border-b border-line flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-fg">
                    Anticipo por ejercicio fiscal
                  </span>
                  <span className="text-[10px] text-fg-muted">
                    Base para la amortización en estimaciones (default 10%)
                  </span>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-canvas/60 text-[10px] uppercase text-fg-muted border-b border-line">
                      <th className="py-2 px-3.5">Año fiscal</th>
                      <th className="py-2 px-3 text-right">Monto de anticipo</th>
                      <th className="py-2 px-3.5 text-right">% Amortización</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {selectedContrato.anticipos_por_ejercicio.map((ej) => (
                      <tr key={ej.id}>
                        <td className="py-2 px-3.5 font-semibold text-fg">{ej.anio}</td>
                        <td className="py-2 px-3 text-right font-medium text-ok-fg">
                          {formatMXN(ej.monto)}
                        </td>
                        <td className="py-2 px-3.5 text-right font-semibold text-accent">
                          {ej.porcentaje_amortizacion}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-warn-bg/60 border border-warn-line text-warn-fg text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              Esta obra aún no tiene un contrato formal registrado. Captura el contrato para
              vincular contratista, monto y anticipo.
            </span>
          </div>
        )}
      </div>

      {/* SECCIÓN 2: Pólizas de Fianza */}
      <PolizasSection
        selectedPolizas={selectedPolizas}
        canManageLegal={canManageLegal}
        onNewPoliza={(presetTipo: TipoPolizaFianza) =>
          setPolizaModalMode({ kind: 'create', presetTipo })
        }
        onEditPoliza={(poliza: PolizaFianza) =>
          setPolizaModalMode({ kind: 'edit', poliza })
        }
        onDeletePoliza={deletePolizaForSelectedObra}
      />

      {/* SECCIÓN 2B: Expediente Previo al Inicio de Obra */}
      <ExpedientePrevioSection
        idObraNum={idObraNum}
        canManageLegal={canManageLegal}
        onDocumentsChanged={loadDocumentos}
      />

      {/* SECCIÓN 3: Panel de Recepción Física y Finiquito (RF-RES-05) */}
      <CierreObraPanel />

      {/* SECCIÓN 4: Expediente documental real (RF-ADM-07) */}
      <ExpedienteDocumentalSection
        idObraNum={idObraNum}
        docs={docs}
        loadingDocs={loadingDocs}
        docsError={docsError}
        isDirectivo={isDirectivo}
        onRefresh={() => void loadDocumentos()}
        onError={setDocsError}
      />

      {/* Modal Alta / Edición de Contrato */}
      {showContratoModal && (
        <ContratoModal
          onClose={() => setShowContratoModal(false)}
          onSaved={async (okMsg) => {
            setShowContratoModal(false);
            setFeedbackMsg(okMsg);
            await loadDocumentos();
          }}
        />
      )}

      {/* Modal Alta / Edición de Póliza de Fianza */}
      {polizaModalMode && (
        <PolizaModal
          mode={polizaModalMode}
          onClose={() => setPolizaModalMode(null)}
          onSaved={async (okMsg) => {
            setPolizaModalMode(null);
            setFeedbackMsg(okMsg);
            await loadDocumentos();
          }}
        />
      )}
    </div>
  );
};
