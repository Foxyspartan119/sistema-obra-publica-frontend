import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  ShieldAlert,
  FilePlus2,
  CheckCircle2,
  FileSpreadsheet,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useObra } from '../context/ObraContext';
import {
  formatMXN,
  getFileDisplayName,
  triggerBlobDownload,
} from '../utils/formatters';
import { useToast } from '../components/common/ToastProvider';
import {
  isConceptoExtraordinario,
  obrasService,
  type BackendConceptoMaestro,
  type BackendConceptoObra,
  type BackendImportacionExcelObra,
  type BackendResumenPresupuestoObra,
} from '../services/obras.service';
import {
  adminService,
  type BackendUnidadMedida,
} from '../services/admin.service';
import {
  CatalogoPartidasTable,
  type CatalogoPartidaGroup,
} from '../components/obra/catalogo/CatalogoPartidasTable';
import { CatalogoConceptoModal } from '../components/obra/catalogo/CatalogoConceptoModal';
import { CatalogoImportExcelModal } from '../components/obra/catalogo/CatalogoImportExcelModal';
import { CatalogoExtraordinarioModal } from '../components/obra/catalogo/CatalogoExtraordinarioModal';

interface CatalogoPageProps {
  onNavigateSection?: (section: string) => void;
}

/**
 * Vista principal del Catálogo de Conceptos de la obra activa.
 * Coordina el resumen de tope presupuestal, filtros, agrupación por partidas
 * y los modales de alta/edición, importación Excel y conceptos extraordinarios.
 */
export const CatalogoPage: React.FC<CatalogoPageProps> = ({ onNavigateSection }) => {
  const { user } = useAuth();
  const { selectedObra, hasSelectedObra, selectedObraMontoContrato } = useObra();
  const { notifySuccess, notifyError } = useToast();

  const idObraNum = useMemo(() => {
    const id = selectedObra.idObra ?? Number(selectedObra.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  }, [selectedObra.id, selectedObra.idObra]);

  const isSuperintendente = user?.rol === 'SUPERINTENDENTE';
  const isResidente = user?.rol === 'RESIDENTE';
  const isAdmin = user?.rol === 'ADMINISTRADOR';
  const isDirectivo = user?.rol === 'DIRECTIVO';

  const canManageBaseConcept = !isDirectivo && (isSuperintendente || isAdmin);
  const canImportObraExcel = !isDirectivo && (isSuperintendente || isAdmin);
  const canImportMaestroExcel = !isDirectivo && isAdmin;
  const canInjectExtraordinario = !isDirectivo && isResidente;

  const [conceptos, setConceptos] = useState<BackendConceptoObra[]>([]);
  const [resumenPartidas, setResumenPartidas] =
    useState<BackendResumenPresupuestoObra | null>(null);
  const [catalogoMaestro, setCatalogoMaestro] = useState<BackendConceptoMaestro[]>([]);
  const [unidades, setUnidades] = useState<BackendUnidadMedida[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingApuId, setDownloadingApuId] = useState<number | null>(null);
  const [deletingConceptId, setDeletingConceptId] = useState<number | null>(null);

  const [search, setSearch] = useState('');
  const [partidaFilter, setPartidaFilter] = useState<string>('TODAS');
  const [tipoFilter, setTipoFilter] = useState<'TODOS' | 'ORDINARIO' | 'EXTRAORDINARIO'>('TODOS');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lastImportStats, setLastImportStats] = useState<BackendImportacionExcelObra | null>(null);

  // Estado de apertura de los 3 modales delegados
  const [showOrdModal, setShowOrdModal] = useState(false);
  const [editingConcept, setEditingConcept] = useState<BackendConceptoObra | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showExtModal, setShowExtModal] = useState(false);

  /** Consulta en paralelo catálogo maestro, unidades, conceptos de obra y resumen de partidas. */
  const loadCatalogoData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [maestroList, unidadesList, conceptosList, resumen] = await Promise.all([
        obrasService.listCatalogoMaestro({ limit: 200 }).catch(() => [] as BackendConceptoMaestro[]),
        adminService.listUnidadesMedida().catch(() => [] as BackendUnidadMedida[]),
        idObraNum
          ? obrasService.listConceptosObra(idObraNum)
          : Promise.resolve([] as BackendConceptoObra[]),
        idObraNum
          ? obrasService.getResumenPartidasObra(idObraNum).catch(() => null)
          : Promise.resolve(null),
      ]);

      setCatalogoMaestro(maestroList);
      setUnidades(unidadesList);
      setConceptos(conceptosList);
      setResumenPartidas(resumen);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo consultar el catálogo de conceptos desde el servidor.'
      );
    } finally {
      setLoading(false);
    }
  }, [idObraNum]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      obrasService.listCatalogoMaestro({ limit: 200 }).catch(() => [] as BackendConceptoMaestro[]),
      adminService.listUnidadesMedida().catch(() => [] as BackendUnidadMedida[]),
      idObraNum
        ? obrasService.listConceptosObra(idObraNum)
        : Promise.resolve([] as BackendConceptoObra[]),
      idObraNum
        ? obrasService.getResumenPartidasObra(idObraNum).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([maestroList, unidadesList, conceptosList, resumen]) => {
        if (cancelled) return;
        setCatalogoMaestro(maestroList);
        setUnidades(unidadesList);
        setConceptos(conceptosList);
        setResumenPartidas(resumen);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'No se pudo consultar el catálogo de conceptos desde el servidor.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idObraNum]);

  const unidadesById = useMemo(() => {
    const map: Record<number, BackendUnidadMedida> = {};
    for (const u of unidades) map[u.id_unidad] = u;
    return map;
  }, [unidades]);

  const partidasDisponibles = useMemo(() => {
    const names = new Set<string>();
    for (const c of conceptos) names.add(c.partida);
    return Array.from(names).sort();
  }, [conceptos]);

  const totalCalculado = useMemo(() => {
    if (resumenPartidas) {
      return Number(resumenPartidas.total_presupuesto_calculado ?? 0);
    }
    return conceptos.reduce((acc, c) => {
      const vol =
        Number(c.cantidad_presupuestada ?? 0) + Number(c.cantidad_adicional_autorizada ?? 0);
      return acc + vol * Number(c.precio_unitario ?? 0);
    }, 0);
  }, [resumenPartidas, conceptos]);

  const presupuestoTope = resumenPartidas
    ? Number(resumenPartidas.presupuesto_tope_obra ?? 0)
    : selectedObraMontoContrato;

  const saldoDisponible = resumenPartidas
    ? Number(resumenPartidas.saldo_disponible_catalogo ?? 0)
    : Math.max(0, presupuestoTope - totalCalculado);

  const porcentajeAsignado =
    presupuestoTope > 0 ? Math.min(100, (totalCalculado / presupuestoTope) * 100) : 0;

  const filteredConceptos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conceptos.filter((c) => {
      const isExt = isConceptoExtraordinario(c);
      if (tipoFilter === 'EXTRAORDINARIO' && !isExt) return false;
      if (tipoFilter === 'ORDINARIO' && isExt) return false;
      if (partidaFilter !== 'TODAS' && c.partida !== partidaFilter) return false;
      if (!q) return true;
      const unitLabel = unidadesById[c.id_unidad]?.clave ?? '';
      return (
        c.clave_concepto.toLowerCase().includes(q) ||
        c.descripcion.toLowerCase().includes(q) ||
        c.partida.toLowerCase().includes(q) ||
        c.subpartida.toLowerCase().includes(q) ||
        unitLabel.toLowerCase().includes(q) ||
        (c.fecha_inicio_programada ?? '').includes(q) ||
        (c.fecha_fin_programada ?? '').includes(q)
      );
    });
  }, [conceptos, search, partidaFilter, tipoFilter, unidadesById]);

  const groupedByPartida = useMemo<CatalogoPartidaGroup[]>(() => {
    const groups = new Map<string, BackendConceptoObra[]>();
    for (const c of filteredConceptos) {
      const current = groups.get(c.partida) ?? [];
      current.push(c);
      groups.set(c.partida, current);
    }
    return Array.from(groups.entries()).map(([partida, items]) => {
      const subtotal = items.reduce((acc, c) => {
        const vol =
          Number(c.cantidad_presupuestada ?? 0) + Number(c.cantidad_adicional_autorizada ?? 0);
        return acc + vol * Number(c.precio_unitario ?? 0);
      }, 0);
      const incidenciaPct = totalCalculado > 0 ? (subtotal / totalCalculado) * 100 : 0;
      return { partida, items, subtotal, incidenciaPct };
    });
  }, [filteredConceptos, totalCalculado]);

  const handleDeleteConcept = async (concepto: BackendConceptoObra) => {
    const confirmed = window.confirm(
      `¿Eliminar el concepto ordinario "${concepto.clave_concepto}" del catálogo de esta obra?\n\nEsta acción solo desvincula el concepto de la obra (no modifica el Catálogo Maestro) y solo procede antes de la Nota #1 de Apertura.`
    );
    if (!confirmed) return;

    setDeletingConceptId(concepto.id_obra_concepto);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await obrasService.deleteConceptoObra(concepto.id_obra_concepto);
      setSuccessMsg(res.detalle);
      notifySuccess('Eliminar concepto', res.detalle);
      await loadCatalogoData();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar el concepto del catálogo de la obra.';
      setErrorMsg(msg);
      notifyError('Eliminar concepto', msg);
    } finally {
      setDeletingConceptId(null);
    }
  };

  const handleDownloadDictamenApu = async (concepto: BackendConceptoObra) => {
    if (!idObraNum) return;
    setDownloadingApuId(concepto.id_obra_concepto);
    try {
      const { blob, fileName } = await obrasService.downloadDocumentoObra(
        idObraNum,
        'DICTAMEN_APU',
        concepto.id_obra_concepto
      );
      const resolvedName =
        fileName ||
        getFileDisplayName(
          concepto.dictamen_apu_url,
          `dictamen_apu_${concepto.clave_concepto}.pdf`
        );
      triggerBlobDownload(blob, resolvedName);
      notifySuccess('Descargar dictamen APU', `Archivo "${resolvedName}" descargado.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el dictamen APU desde el servidor.';
      setErrorMsg(msg);
      notifyError('Descargar dictamen APU', msg);
    } finally {
      setDownloadingApuId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            {hasSelectedObra
              ? `${selectedObra.nombre} · Contrato ${selectedObra.contrato} · Presupuesto y fechas programadas`
              : 'Catálogo de conceptos y catálogo maestro'}
          </p>
          <h1 className="text-2xl font-normal text-fg tracking-tight mt-0.5">
            Catálogo de conceptos
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadCatalogoData()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line-strong bg-surface hover:border-brand text-xs font-medium text-fg-soft cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>

          {(canImportObraExcel || canImportMaestroExcel) && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-line-strong bg-surface hover:border-brand text-xs font-semibold text-fg-soft cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-ok-fg" />
              <span>Importar Excel (.xlsx)</span>
            </button>
          )}

          {canManageBaseConcept && (
            <button
              type="button"
              disabled={!idObraNum}
              onClick={() => {
                setErrorMsg(null);
                setEditingConcept(null);
                setShowOrdModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar concepto base</span>
            </button>
          )}

          {canInjectExtraordinario && (
            <button
              type="button"
              disabled={!idObraNum}
              onClick={() => {
                setErrorMsg(null);
                setShowExtModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Inyectar extraordinario (APU)</span>
            </button>
          )}
        </div>
      </div>

      {/* Resumen presupuestal desde GET /obras/{id}/conceptos/resumen-partidas */}
      <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-fg">
            Control de tope presupuestal ({resumenPartidas?.total_conceptos ?? conceptos.length}{' '}
            conceptos)
          </span>
          <span className="text-fg-soft">
            <strong>{formatMXN(totalCalculado)}</strong> de{' '}
            <strong>{formatMXN(presupuestoTope)}</strong> tope ({porcentajeAsignado.toFixed(1)}%)
          </span>
        </div>

        <div className="h-2 bg-subtle rounded-full overflow-hidden">
          <div
            className="h-full bg-brand rounded-full"
            style={{ width: `${porcentajeAsignado}%` }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1 text-[11px]">
          <div className="p-2.5 rounded-lg bg-canvas border border-line">
            <span className="text-fg-muted block">Total Presupuesto Calculado</span>
            <strong className="text-accent text-xs">{formatMXN(totalCalculado)}</strong>
          </div>
          <div className="p-2.5 rounded-lg bg-canvas border border-line">
            <span className="text-fg-muted block">Presupuesto Tope Obra</span>
            <strong className="text-fg text-xs">{formatMXN(presupuestoTope)}</strong>
          </div>
          <div className="p-2.5 rounded-lg bg-canvas border border-line">
            <span className="text-fg-muted block">Saldo Disponible Catálogo</span>
            <strong className="text-ok-fg text-xs">{formatMXN(saldoDisponible)}</strong>
          </div>
          <div className="p-2.5 rounded-lg bg-canvas border border-line">
            <span className="text-fg-muted block">Catálogo Maestro Institucional</span>
            <strong className="text-fg text-xs">{catalogoMaestro.length} concepto(s)</strong>
          </div>
        </div>

        {resumenPartidas && resumenPartidas.partidas.length > 0 && (
          <div className="pt-2 border-t border-line flex flex-wrap gap-2 text-[11px]">
            {resumenPartidas.partidas.map((p) => (
              <span
                key={p.partida}
                className="px-2.5 py-1 rounded-md bg-canvas border border-line text-fg-soft"
              >
                <strong>{p.partida}</strong> ({p.cantidad_conceptos}):{' '}
                {formatMXN(Number(p.importe_subtotal))}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Resultado de última importación Excel */}
      {lastImportStats && (
        <div className="p-3.5 rounded-xl bg-info-bg/50 border border-info-line text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-fg">Resumen de importación Excel:</span>
            <span>
              Reutilizados del maestro:{' '}
              <strong className="text-accent">{lastImportStats.reutilizados_maestro}</strong>
            </span>
            <span>
              Nuevos en maestro:{' '}
              <strong className="text-ok-fg">{lastImportStats.nuevos_en_maestro}</strong>
            </span>
            <span>
              Vinculados a obra:{' '}
              <strong className="text-fg">{lastImportStats.vinculados_a_obra}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLastImportStats(null)}
            className="underline text-fg-muted cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Alertas */}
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

      {successMsg && (
        <div className="flex items-start justify-between gap-3 p-3 rounded-lg bg-ok-bg border border-ok-line text-ok-fg text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por clave, concepto, partida, unidad o fecha"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-surface border border-line text-fg focus:border-brand"
          />
        </div>

        <select
          aria-label="Filtrar por partida"
          value={partidaFilter}
          onChange={(e) => setPartidaFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg bg-surface border border-line text-fg-soft cursor-pointer"
        >
          <option value="TODAS">Todas las partidas</option>
          {partidasDisponibles.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por tipo de concepto"
          value={tipoFilter}
          onChange={(e) =>
            setTipoFilter(e.target.value as 'TODOS' | 'ORDINARIO' | 'EXTRAORDINARIO')
          }
          className="px-3 py-2 text-xs rounded-lg bg-surface border border-line text-fg-soft cursor-pointer"
        >
          <option value="TODOS">Todos los tipos</option>
          <option value="ORDINARIO">Ordinarios</option>
          <option value="EXTRAORDINARIO">Extraordinarios (APU)</option>
        </select>
      </div>

      {/* Tabla agrupada por partidas */}
      <CatalogoPartidasTable
        loading={loading}
        idObraNum={idObraNum}
        groupedByPartida={groupedByPartida}
        totalCalculado={totalCalculado}
        unidadesById={unidadesById}
        showActionColumn={canManageBaseConcept}
        downloadingApuId={downloadingApuId}
        deletingConceptId={deletingConceptId}
        onDownloadDictamenApu={(c) => void handleDownloadDictamenApu(c)}
        onEditConcept={(c) => {
          setErrorMsg(null);
          setEditingConcept(c);
          setShowOrdModal(true);
        }}
        onDeleteConcept={(c) => void handleDeleteConcept(c)}
        onNavigateSection={onNavigateSection}
      />

      {/* Modales delegados */}
      <CatalogoConceptoModal
        open={showOrdModal}
        idObraNum={idObraNum}
        editingConcept={editingConcept}
        catalogoMaestro={catalogoMaestro}
        unidades={unidades}
        defaultFechaInicio={selectedObra.fechaInicio ?? ''}
        defaultFechaFin={selectedObra.fechaFinIso ?? ''}
        onClose={() => {
          setShowOrdModal(false);
          setEditingConcept(null);
        }}
        onSaved={(msg) => {
          setSuccessMsg(msg);
          void loadCatalogoData();
        }}
        onError={setErrorMsg}
      />

      <CatalogoImportExcelModal
        open={showImportModal}
        idObraNum={idObraNum}
        obraNombre={selectedObra.nombre}
        canImportObraExcel={canImportObraExcel}
        canImportMaestroExcel={canImportMaestroExcel}
        onClose={() => setShowImportModal(false)}
        onImported={(msg, stats) => {
          setLastImportStats(stats);
          setSuccessMsg(msg);
          void loadCatalogoData();
        }}
      />

      <CatalogoExtraordinarioModal
        open={showExtModal}
        idObraNum={idObraNum}
        obraNombre={selectedObra.nombre}
        unidades={unidades}
        defaultFechaInicio={selectedObra.fechaInicio ?? ''}
        defaultFechaFin={selectedObra.fechaFinIso ?? ''}
        onClose={() => setShowExtModal(false)}
        onCreated={(msg) => {
          setSuccessMsg(msg);
          void loadCatalogoData();
        }}
      />
    </div>
  );
};
