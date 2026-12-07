import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  ContratistaRecord,
  ContratoObra,
  ObraPortfolioItem,
  OperationalRole,
  PolizaFianza,
} from '../types/obra.types';
import { useAuth } from './AuthContext';
import {
  obrasService,
  type BackendContratista,
  type BackendContrato,
  type BackendContratoAnticipo,
  type BackendPoliza,
  type ListObrasParams,
} from '../services/obras.service';
import { adminService, type BackendTipoPoliza } from '../services/admin.service';
import { formatMontoLabel } from '../utils/formatters';
import {
  EMPTY_OBRA_PLACEHOLDER,
  RESOURCE_CATALOG,
  type CatalogoConcepto,
  type NewObraInput,
  type ResourceAllocation,
  type ResourceCatalogItem,
  type ResourceCategory,
} from './obra.constants';
import {
  mapBackendContratista,
  mapBackendContrato,
  mapBackendObra,
  mapBackendPoliza,
} from './obra.mappers';

// Re-exportaciones para mantener 100% de compatibilidad con consumidores existentes.
export {
  RESOURCE_CATALOG,
  type CatalogoConcepto,
  type NewObraInput,
  type ResourceAllocation,
  type ResourceCatalogItem,
  type ResourceCategory,
};

interface ObraContextValue {
  obras: ObraPortfolioItem[];
  loadingObras: boolean;
  obrasError: string | null;
  hasSelectedObra: boolean;
  selectedObra: ObraPortfolioItem;
  selectedObraMontoContrato: number;
  selectedConceptos: CatalogoConcepto[];
  contratistas: ContratistaRecord[];
  selectedContrato: ContratoObra | null;
  selectedPolizas: PolizaFianza[];
  pendingBitacoraByRole: Record<OperationalRole, number>;
  refreshObras: (params?: ListObrasParams) => Promise<ObraPortfolioItem[]>;
  selectObraById: (obraId: string) => void;
  addObra: (input: NewObraInput) => Promise<ObraPortfolioItem>;
  updateObra: (
    obraId: string,
    input: Partial<NewObraInput>
  ) => Promise<ObraPortfolioItem>;
  updateObraStatus: (
    obraId: string,
    estado: ObraPortfolioItem['estado'],
    vacanteRol?: string
  ) => void;
  updateObraAvance: (
    obraId: string,
    updates: Partial<
      Pick<ObraPortfolioItem, 'avanceFisico' | 'avanceProgramado' | 'avanceFinanciero'>
    >
  ) => void;
  getAvailableForObra: (obraId: string, resourceId: string) => number;
  setObraAllocations: (obraId: string, allocations: ResourceAllocation[]) => void;
  addConceptoToSelectedObra: (concepto: CatalogoConcepto) => void;
  updateConceptoInSelectedObra: (originalClave: string, concepto: CatalogoConcepto) => void;
  importConceptosToSelectedObra: (nuevos: CatalogoConcepto[]) => { added: number; updated: number };
  autorizarAdicionalConcepto: (clave: string, delta: number) => void;
  addContratista: (
    input: Omit<ContratistaRecord, 'id' | 'activo'>
  ) => Promise<ContratistaRecord>;
  toggleContratistaActivo: (id: string) => Promise<void>;
  saveContratoForSelectedObra: (
    input: Omit<ContratoObra, 'id' | 'obraId'>,
    lugarObra?: string
  ) => Promise<ContratoObra>;
  savePolizaForSelectedObra: (
    input: Omit<PolizaFianza, 'id' | 'obraId' | 'contratoId'> & { id?: string }
  ) => Promise<PolizaFianza>;
  deletePolizaForSelectedObra: (polizaId: string) => void;
  setPendingBitacoraByRole: (counts: Record<OperationalRole, number>) => void;
}

const ObraContext = createContext<ObraContextValue | undefined>(undefined);

/**
 * Proveedor central del portafolio de obras, obra activa, contratistas, contratos y pólizas.
 * Sincroniza automáticamente con el backend FastAPI al autenticar o cambiar de obra activa.
 */
export const ObraProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth();

  const [obras, setObras] = useState<ObraPortfolioItem[]>([]);
  const [loadingObras, setLoadingObras] = useState(false);
  const [obrasError, setObrasError] = useState<string | null>(null);
  const [selectedObraId, setSelectedObraId] = useState<string>('');

  const [allocationsByObra, setAllocationsByObra] = useState<
    Record<string, ResourceAllocation[]>
  >({});
  const [conceptosByObra, setConceptosByObra] = useState<
    Record<string, CatalogoConcepto[]>
  >({});
  const [contratistas, setContratistas] = useState<ContratistaRecord[]>([]);
  const [tiposPoliza, setTiposPoliza] = useState<BackendTipoPoliza[]>([]);
  const [contratosByObra, setContratosByObra] = useState<
    Record<string, ContratoObra>
  >({});
  const [polizasByObra, setPolizasByObra] = useState<
    Record<string, PolizaFianza[]>
  >({});
  const [pendingBitacoraByRole, setPendingBitacoraByRole] = useState<
    Record<OperationalRole, number>
  >({
    RESIDENTE: 0,
    SUPERVISOR: 0,
    SUPERINTENDENTE: 0,
  });

  /** Recarga en paralelo obras, padrón de empresas contratistas y catálogo de tipos de póliza. */
  const refreshObras = useCallback(
    async (params: ListObrasParams = {}): Promise<ObraPortfolioItem[]> => {
      setLoadingObras(true);
      setObrasError(null);
      try {
        const [rawObras, rawEmpresas, rawTiposPoliza] = await Promise.all([
          obrasService.listObras(params),
          obrasService.listEmpresas().catch(() => [] as BackendContratista[]),
          adminService.listTiposPoliza().catch(() => [] as BackendTipoPoliza[]),
        ]);

        const mappedEmpresas = rawEmpresas.map(mapBackendContratista);
        setContratistas(mappedEmpresas);
        if (rawTiposPoliza.length > 0) {
          setTiposPoliza(rawTiposPoliza);
        }

        const mappedObras = rawObras.map((o) =>
          mapBackendObra(o, contratosByObra[String(o.id_obra)], mappedEmpresas)
        );
        setObras(mappedObras);
        setSelectedObraId((prev) =>
          prev && mappedObras.some((o) => o.id === prev)
            ? prev
            : (mappedObras[0]?.id ?? '')
        );
        return mappedObras;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el listado de obras desde el servidor.';
        setObrasError(message);
        return [];
      } finally {
        setLoadingObras(false);
      }
    },
    [contratosByObra]
  );

  // Hidrata el portafolio al iniciar sesión y limpia el estado en memoria al cerrar sesión.
  useEffect(() => {
    let cancelled = false;

    const syncObras = async () => {
      if (!user) {
        await Promise.resolve();
        if (cancelled) return;
        setObras([]);
        setSelectedObraId('');
        setContratistas([]);
        setContratosByObra({});
        setPolizasByObra({});
        setObrasError(null);
        setLoadingObras(false);
        return;
      }

      setLoadingObras(true);
      setObrasError(null);
      try {
        const [rawObras, rawEmpresas, rawTiposPoliza] = await Promise.all([
          obrasService.listObras(),
          obrasService.listEmpresas().catch(() => [] as BackendContratista[]),
          adminService.listTiposPoliza().catch(() => [] as BackendTipoPoliza[]),
        ]);

        if (cancelled) return;

        const mappedEmpresas = rawEmpresas.map(mapBackendContratista);
        setContratistas(mappedEmpresas);
        setTiposPoliza(rawTiposPoliza);

        const mappedObras = rawObras.map((o) => mapBackendObra(o, null, mappedEmpresas));
        setObras(mappedObras);
        setSelectedObraId((prev) =>
          prev && mappedObras.some((o) => o.id === prev)
            ? prev
            : (mappedObras[0]?.id ?? '')
        );
      } catch (err) {
        if (!cancelled) {
          setObrasError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar el portafolio de obras.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingObras(false);
        }
      }
    };

    void syncObras();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const selectedObra = useMemo<ObraPortfolioItem>(() => {
    if (obras.length === 0) return EMPTY_OBRA_PLACEHOLDER;
    return obras.find((o) => o.id === selectedObraId) ?? obras[0];
  }, [obras, selectedObraId]);

  const hasSelectedObra = Boolean(selectedObra.id);

  // Al cambiar la obra activa, consulta su contrato principal, anticipos fiscales y pólizas.
  useEffect(() => {
    if (!user || !selectedObra.id) return;
    const idObraNum = selectedObra.idObra ?? Number(selectedObra.id);
    if (!Number.isInteger(idObraNum) || idObraNum <= 0) return;

    let cancelled = false;
    const loadObraDetails = async () => {
      try {
        const contratos = await obrasService.listContratosByObra(idObraNum);
        if (cancelled) return;

        if (contratos.length === 0) {
          setPolizasByObra((prev) => ({ ...prev, [selectedObra.id]: [] }));
          return;
        }

        const primaryContrato = contratos[0];
        const [anticipos, polizas] = await Promise.all([
          obrasService.listAnticiposByContrato(primaryContrato.id_contrato).catch(() => []),
          obrasService.listPolizasByContrato(primaryContrato.id_contrato).catch(() => []),
        ]);

        if (cancelled) return;

        const mappedContrato = mapBackendContrato(primaryContrato, anticipos);
        setContratosByObra((prev) => ({
          ...prev,
          [selectedObra.id]: mappedContrato,
        }));

        const mappedPolizas = polizas.map((p) =>
          mapBackendPoliza(p, selectedObra.id, tiposPoliza, mappedContrato.monto_anticipo)
        );
        setPolizasByObra((prev) => ({
          ...prev,
          [selectedObra.id]: mappedPolizas,
        }));

        const contratistaObj = contratistas.find(
          (c) => c.id === mappedContrato.id_contratista
        );
        setObras((prev) =>
          prev.map((o) =>
            o.id === selectedObra.id
              ? {
                  ...o,
                  contrato: mappedContrato.numero_contrato,
                  contratista: contratistaObj?.razon_social ?? o.contratista,
                  presupuestoTotal: mappedContrato.monto_contrato,
                  montoLabel: formatMontoLabel(mappedContrato.monto_contrato),
                }
              : o
          )
        );
      } catch {
        // Sin contrato o sin permisos para consultar detalles de esta obra
      }
    };

    void loadObraDetails();
    return () => {
      cancelled = true;
    };
  }, [user, selectedObra.id, selectedObra.idObra, tiposPoliza, contratistas]);

  const selectedContrato = selectedObra.id
    ? (contratosByObra[selectedObra.id] ?? null)
    : null;

  const selectedObraMontoContrato =
    selectedContrato?.monto_contrato ??
    selectedObra.presupuestoTotal ??
    0;

  const selectedConceptos = selectedObra.id
    ? (conceptosByObra[selectedObra.id] ?? [])
    : [];

  const selectedPolizas = selectedObra.id ? (polizasByObra[selectedObra.id] ?? []) : [];

  const selectObraById = useCallback(
    (obraId: string) => {
      if (obras.some((o) => o.id === obraId)) {
        setSelectedObraId(obraId);
      }
    },
    [obras]
  );

  const addObra = useCallback(
    async (input: NewObraInput): Promise<ObraPortfolioItem> => {
      const lugar = (input.lugar_obra ?? input.ubicacion ?? '').trim() || undefined;
      const createdBackend = await obrasService.createObra({
        nombre_obra: input.nombre_obra.trim(),
        lugar_obra: lugar,
        presupuesto_total: input.presupuesto_total,
        fecha_inicio: input.fecha_inicio,
        fecha_fin: input.fecha_fin,
      });

      const created = mapBackendObra(createdBackend, null, contratistas);
      setObras((prev) => [created, ...prev]);
      setSelectedObraId((prev) => prev || created.id);
      setConceptosByObra((prev) => ({
        ...prev,
        [created.id]: [],
      }));
      return created;
    },
    [contratistas]
  );

  const updateObra = useCallback(
    async (obraId: string, input: Partial<NewObraInput>): Promise<ObraPortfolioItem> => {
      const idObraNum = Number(obraId);
      const rawLugar = input.lugar_obra ?? input.ubicacion;
      const updatedBackend = await obrasService.updateObra(idObraNum, {
        nombre_obra: input.nombre_obra?.trim(),
        lugar_obra: rawLugar !== undefined ? rawLugar.trim() || null : undefined,
        presupuesto_total: input.presupuesto_total,
        fecha_inicio: input.fecha_inicio,
        fecha_fin: input.fecha_fin,
      });

      const updated = mapBackendObra(
        updatedBackend,
        contratosByObra[obraId],
        contratistas
      );
      setObras((prev) => prev.map((o) => (o.id === obraId ? { ...o, ...updated } : o)));
      return updated;
    },
    [contratosByObra, contratistas]
  );

  const updateObraStatus = useCallback(
    (obraId: string, estado: ObraPortfolioItem['estado'], vacanteRol?: string) => {
      setObras((prev) =>
        prev.map((o) =>
          o.id === obraId
            ? {
                ...o,
                estado,
                vacanteRol:
                  estado === 'ALERTA_VACANTE_OPERATIVA' ? vacanteRol : undefined,
              }
            : o
        )
      );
    },
    []
  );

  const updateObraAvance = useCallback(
    (
      obraId: string,
      updates: Partial<
        Pick<ObraPortfolioItem, 'avanceFisico' | 'avanceProgramado' | 'avanceFinanciero'>
      >
    ) => {
      setObras((prev) =>
        prev.map((o) => (o.id === obraId ? { ...o, ...updates } : o))
      );
    },
    []
  );

  /**
   * Calcula cuántas unidades de un recurso siguen libres para una obra dada,
   * descontando lo que ya está asignado simultáneamente en otras obras.
   */
  const getAvailableForObra = useCallback(
    (obraId: string, resourceId: string): number => {
      const item = RESOURCE_CATALOG.find((r) => r.id === resourceId);
      if (!item) return 0;

      let usedInOtherObras = 0;
      for (const [otherObraId, list] of Object.entries(allocationsByObra)) {
        if (otherObraId === obraId) continue;
        const found = list.find((a) => a.resourceId === resourceId);
        if (found) usedInOtherObras += found.cantidad;
      }

      return Math.max(0, item.totalFlota - usedInOtherObras);
    },
    [allocationsByObra]
  );

  const setObraAllocations = useCallback(
    (obraId: string, allocations: ResourceAllocation[]) => {
      setAllocationsByObra((prev) => ({
        ...prev,
        [obraId]: allocations,
      }));
    },
    []
  );

  const addConceptoToSelectedObra = useCallback(
    (concepto: CatalogoConcepto) => {
      if (!selectedObra.id) return;
      setConceptosByObra((prev) => {
        const current = prev[selectedObra.id] ?? [];
        return {
          ...prev,
          [selectedObra.id]: [...current, concepto],
        };
      });
    },
    [selectedObra.id]
  );

  const updateConceptoInSelectedObra = useCallback(
    (originalClave: string, concepto: CatalogoConcepto) => {
      if (!selectedObra.id) return;
      setConceptosByObra((prev) => {
        const current = prev[selectedObra.id] ?? [];
        return {
          ...prev,
          [selectedObra.id]: current.map((c) =>
            c.clave === originalClave ? concepto : c
          ),
        };
      });
    },
    [selectedObra.id]
  );

  const importConceptosToSelectedObra = useCallback(
    (nuevos: CatalogoConcepto[]): { added: number; updated: number } => {
      const existingList = conceptosByObra[selectedObra.id] ?? [];
      const merged = [...existingList];
      let added = 0;
      let updated = 0;

      for (const incoming of nuevos) {
        const idx = merged.findIndex(
          (c) => c.clave.toUpperCase() === incoming.clave.toUpperCase()
        );
        if (idx >= 0) {
          merged[idx] = {
            ...merged[idx],
            ...incoming,
            cantidadEjecutada: merged[idx].cantidadEjecutada,
            cantidadAdicionalAutorizada: merged[idx].cantidadAdicionalAutorizada,
          };
          updated += 1;
        } else {
          merged.push(incoming);
          added += 1;
        }
      }

      if (selectedObra.id) {
        setConceptosByObra((prev) => ({
          ...prev,
          [selectedObra.id]: merged,
        }));
      }
      return { added, updated };
    },
    [conceptosByObra, selectedObra.id]
  );

  const autorizarAdicionalConcepto = useCallback(
    (clave: string, delta: number) => {
      if (!selectedObra.id) return;
      setConceptosByObra((prev) => {
        const current = prev[selectedObra.id] ?? [];
        return {
          ...prev,
          [selectedObra.id]: current.map((c) =>
            c.clave === clave
              ? { ...c, cantidadAdicionalAutorizada: c.cantidadAdicionalAutorizada + delta }
              : c
          ),
        };
      });
    },
    [selectedObra.id]
  );

  const addContratista = useCallback(
    async (
      input: Omit<ContratistaRecord, 'id' | 'activo'>
    ): Promise<ContratistaRecord> => {
      const createdBackend = await obrasService.createEmpresa({
        rfc: input.rfc.trim().toUpperCase(),
        razon_social: input.razon_social.trim(),
        registro_iva: input.registro_iva?.trim() || null,
        registro_cmic: input.registro_cmic?.trim() || null,
        registro_padron: input.registro_padron?.trim() || null,
      });

      const created: ContratistaRecord = {
        ...mapBackendContratista(createdBackend),
        dominioCorreo: input.dominioCorreo?.trim().toLowerCase() || undefined,
      };
      setContratistas((prev) => [created, ...prev]);
      return created;
    },
    []
  );

  const toggleContratistaActivo = useCallback(async (id: string): Promise<void> => {
    const idNum = Number(id);
    const updatedBackend = await obrasService.deactivateEmpresa(idNum);
    const updated = mapBackendContratista(updatedBackend);
    setContratistas((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...updated } : c))
    );
  }, []);

  /**
   * Crea o actualiza el contrato principal de la obra activa, actualiza `lugar_obra`
   * si cambió y da de alta únicamente los anticipos de ejercicios fiscales aún no registrados.
   */
  const saveContratoForSelectedObra = useCallback(
    async (
      input: Omit<ContratoObra, 'id' | 'obraId'>,
      lugarObra?: string
    ): Promise<ContratoObra> => {
      const idObraNum = selectedObra.idObra ?? Number(selectedObra.id);
      if (!Number.isInteger(idObraNum) || idObraNum <= 0) {
        throw new Error('Selecciona una obra válida antes de registrar un contrato.');
      }

      const idContratistaNum = Number(input.id_contratista);
      if (!Number.isInteger(idContratistaNum) || idContratistaNum <= 0) {
        throw new Error('Selecciona una empresa contratista válida.');
      }

      const existing = contratosByObra[selectedObra.id];
      let savedBackend: BackendContrato;

      if (existing) {
        savedBackend = await obrasService.updateContrato(Number(existing.id), {
          id_contratista: idContratistaNum,
          numero_contrato: input.numero_contrato.trim(),
          fecha_contrato: input.fecha_contrato ?? null,
          numero_adendum: input.adendum?.trim() || null,
          monto_contrato: input.monto_contrato,
          monto_anticipo: input.monto_anticipo,
        });
      } else {
        savedBackend = await obrasService.createContrato({
          id_obra: idObraNum,
          id_contratista: idContratistaNum,
          numero_contrato: input.numero_contrato.trim(),
          fecha_contrato: input.fecha_contrato ?? null,
          numero_adendum: input.adendum?.trim() || null,
          monto_contrato: input.monto_contrato,
          monto_anticipo: input.monto_anticipo,
        });
      }

      if (lugarObra?.trim() && lugarObra.trim() !== selectedObra.ubicacion) {
        await obrasService.updateObra(idObraNum, { lugar_obra: lugarObra.trim() });
      }

      // ContratoAnticipoCreate espera porcentaje_amortizacion_default como fracción en [0, 1] (10% -> 0.1000).
      const existingYears = new Set(
        (existing?.anticipos_por_ejercicio ?? []).map((a) => a.anio)
      );
      for (const ej of input.anticipos_por_ejercicio) {
        if (ej.monto > 0 && !existingYears.has(ej.anio)) {
          const pctFraction = Math.min(
            1,
            Math.max(0, Number((ej.porcentaje_amortizacion / 100).toFixed(4)))
          );
          await obrasService.createAnticipo(savedBackend.id_contrato, {
            ejercicio_fiscal: ej.anio,
            monto_anticipo: ej.monto,
            porcentaje_amortizacion_default: pctFraction,
          });
        }
      }

      const anticiposActuales = await obrasService
        .listAnticiposByContrato(savedBackend.id_contrato)
        .catch(() => [] as BackendContratoAnticipo[]);

      const saved = mapBackendContrato(savedBackend, anticiposActuales);
      if (saved.anticipos_por_ejercicio.length === 0 && input.anticipos_por_ejercicio.length > 0) {
        saved.anticipos_por_ejercicio = input.anticipos_por_ejercicio;
      }

      setContratosByObra((prev) => ({
        ...prev,
        [selectedObra.id]: saved,
      }));

      const contratista = contratistas.find((c) => c.id === saved.id_contratista);
      setObras((prev) =>
        prev.map((o) =>
          o.id === selectedObra.id
            ? {
                ...o,
                contrato: saved.numero_contrato,
                contratista: contratista?.razon_social ?? o.contratista,
                ubicacion: lugarObra?.trim() ? lugarObra.trim() : o.ubicacion,
                presupuestoTotal: saved.monto_contrato,
                montoLabel: formatMontoLabel(saved.monto_contrato),
              }
            : o
        )
      );

      return saved;
    },
    [selectedObra, contratosByObra, contratistas]
  );

  /** Registra o actualiza una póliza de fianza vinculada al contrato principal de la obra activa. */
  const savePolizaForSelectedObra = useCallback(
    async (
      input: Omit<PolizaFianza, 'id' | 'obraId' | 'contratoId'> & { id?: string }
    ): Promise<PolizaFianza> => {
      const contrato = contratosByObra[selectedObra.id];
      if (!contrato) {
        throw new Error('Primero debes registrar el contrato de la obra antes de agregar pólizas.');
      }

      const catalogTipos =
        tiposPoliza.length > 0 ? tiposPoliza : await adminService.listTiposPoliza();
      if (tiposPoliza.length === 0 && catalogTipos.length > 0) {
        setTiposPoliza(catalogTipos);
      }

      const matchedTipo = catalogTipos.find((t) =>
        t.clave.toUpperCase().includes(input.tipo)
      );
      const idTipoPoliza = matchedTipo?.id_tipo_poliza ?? catalogTipos[0]?.id_tipo_poliza;
      if (!idTipoPoliza) {
        throw new Error('No hay tipos de póliza activos configurados en los catálogos maestros.');
      }

      const archivoNombre =
        input.archivoNombre?.trim() || `${input.numero_poliza.trim()}.pdf`;

      let savedBackend: BackendPoliza;
      if (input.id && Number.isInteger(Number(input.id))) {
        savedBackend = await obrasService.updatePoliza(Number(input.id), {
          fecha_emision: input.fecha_emision || null,
          fecha_vencimiento: input.fecha_vencimiento,
          archivo_poliza: archivoNombre,
        });
      } else {
        savedBackend = await obrasService.createPoliza({
          id_contrato: Number(contrato.id),
          id_tipo_poliza: idTipoPoliza,
          numero_poliza: input.numero_poliza.trim(),
          fecha_emision: input.fecha_emision || null,
          fecha_vencimiento: input.fecha_vencimiento,
          archivo_poliza: archivoNombre,
        });
      }

      const saved: PolizaFianza = {
        ...mapBackendPoliza(savedBackend, selectedObra.id, catalogTipos, input.monto_asegurado),
        afianzadora: input.afianzadora.trim() || 'Afianzadora registrada',
        monto_asegurado: input.monto_asegurado,
        estatus: input.estatus,
      };

      setPolizasByObra((prev) => {
        const current = prev[selectedObra.id] ?? [];
        const exists = current.some((p) => p.id === saved.id);
        return {
          ...prev,
          [selectedObra.id]: exists
            ? current.map((p) => (p.id === saved.id ? saved : p))
            : [saved, ...current],
        };
      });

      return saved;
    },
    [contratosByObra, selectedObra.id, tiposPoliza]
  );

  const deletePolizaForSelectedObra = useCallback(
    (polizaId: string) => {
      if (!selectedObra.id) return;
      setPolizasByObra((prev) => ({
        ...prev,
        [selectedObra.id]: (prev[selectedObra.id] ?? []).filter((p) => p.id !== polizaId),
      }));
    },
    [selectedObra.id]
  );

  return (
    <ObraContext.Provider
      value={{
        obras,
        loadingObras,
        obrasError,
        hasSelectedObra,
        selectedObra,
        selectedObraMontoContrato,
        selectedConceptos,
        contratistas,
        selectedContrato,
        selectedPolizas,
        pendingBitacoraByRole,
        refreshObras,
        selectObraById,
        addObra,
        updateObra,
        updateObraStatus,
        updateObraAvance,
        getAvailableForObra,
        setObraAllocations,
        addConceptoToSelectedObra,
        updateConceptoInSelectedObra,
        importConceptosToSelectedObra,
        autorizarAdicionalConcepto,
        addContratista,
        toggleContratistaActivo,
        saveContratoForSelectedObra,
        savePolizaForSelectedObra,
        deletePolizaForSelectedObra,
        setPendingBitacoraByRole,
      }}
    >
      {children}
    </ObraContext.Provider>
  );
};

export function useObra(): ObraContextValue {
  const ctx = useContext(ObraContext);
  if (!ctx) {
    throw new Error('useObra debe utilizarse dentro de un ObraProvider');
  }
  return ctx;
}
