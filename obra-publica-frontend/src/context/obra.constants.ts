import type { ObraPortfolioItem, ObraStatus } from '../types/obra.types';

/** Modelo de concepto de obra usado en el estado compartido del catálogo. */
export interface CatalogoConcepto {
  clave: string;
  partidaId: string;
  descripcion: string;
  alcances: string[];
  unidad: string;
  cantidadPresupuestada: number;
  cantidadAdicionalAutorizada: number;
  cantidadEjecutada: number;
  costoMateriales: number;
  costoInstalacion: number;
  costoDirecto: number;
  indirectosPct: number;
  indirectosMonto: number;
  precioUnitario: number;
  fecha_inicio_programada: string;
  fecha_fin_programada: string;
  tipo: 'ORDINARIO' | 'EXTRAORDINARIO';
  autorizadoPorResidente?: boolean;
  dictamenApuNombre?: string;
}

export type ResourceCategory = 'MAQUINARIA' | 'PERSONAL' | 'EQUIPO';

export interface ResourceCatalogItem {
  id: string;
  categoria: ResourceCategory;
  nombre: string;
  unidad: string;
  totalFlota: number;
}

export interface ResourceAllocation {
  resourceId: string;
  cantidad: number;
}

export interface NewObraInput {
  nombre_obra: string;
  presupuesto_total: number;
  fecha_inicio: string; // YYYY-MM-DD
  fecha_fin: string;    // YYYY-MM-DD
  lugar_obra?: string;
  ubicacion?: string;
}

/**
 * Catálogo base de flota compartida entre obras para validación de disponibilidad en campo.
 */
export const RESOURCE_CATALOG: ResourceCatalogItem[] = [
  // Maquinaria pesada (exclusiva por obra)
  { id: 'maq-retro', categoria: 'MAQUINARIA', nombre: 'Retroexcavadora', unidad: 'unid.', totalFlota: 4 },
  { id: 'maq-excavadora', categoria: 'MAQUINARIA', nombre: 'Excavadora', unidad: 'unid.', totalFlota: 3 },
  { id: 'maq-motoniveladora', categoria: 'MAQUINARIA', nombre: 'Motoniveladora', unidad: 'unid.', totalFlota: 2 },
  { id: 'maq-bulldozer', categoria: 'MAQUINARIA', nombre: 'Bulldozer', unidad: 'unid.', totalFlota: 3 },
  { id: 'maq-grua', categoria: 'MAQUINARIA', nombre: 'Grúa hidráulica', unidad: 'unid.', totalFlota: 3 },
  { id: 'maq-bomba', categoria: 'MAQUINARIA', nombre: 'Bomba de concreto', unidad: 'unid.', totalFlota: 2 },
  { id: 'maq-comp', categoria: 'MAQUINARIA', nombre: 'Compactador vibratorio', unidad: 'unid.', totalFlota: 4 },
  { id: 'maq-volteo', categoria: 'MAQUINARIA', nombre: 'Camión de volteo (14 m³)', unidad: 'unid.', totalFlota: 8 },

  // Personal involucrado por especialidad
  { id: 'per-albanil', categoria: 'PERSONAL', nombre: 'Oficiales albañiles', unidad: 'trab.', totalFlota: 45 },
  { id: 'per-peon', categoria: 'PERSONAL', nombre: 'Peones / Ayudantes generales', unidad: 'trab.', totalFlota: 60 },
  { id: 'per-fierrero', categoria: 'PERSONAL', nombre: 'Fierreros y armadores', unidad: 'trab.', totalFlota: 30 },
  { id: 'per-carpintero', categoria: 'PERSONAL', nombre: 'Carpinteros y encofradores', unidad: 'trab.', totalFlota: 25 },
  { id: 'per-electricista', categoria: 'PERSONAL', nombre: 'Electricistas y plomeros', unidad: 'trab.', totalFlota: 15 },
  { id: 'per-operador', categoria: 'PERSONAL', nombre: 'Operadores de maquinaria', unidad: 'trab.', totalFlota: 12 },
  { id: 'per-topo', categoria: 'PERSONAL', nombre: 'Topógrafos y técnicos', unidad: 'trab.', totalFlota: 8 },

  // Equipo menor y medición
  { id: 'eq-revolvedora', categoria: 'EQUIPO', nombre: 'Revolvedora de concreto', unidad: 'eq.', totalFlota: 6 },
  { id: 'eq-vibrador', categoria: 'EQUIPO', nombre: 'Vibrador de inmersión', unidad: 'eq.', totalFlota: 8 },
  { id: 'eq-estacion', categoria: 'EQUIPO', nombre: 'Estación total / Nivel óptico', unidad: 'eq.', totalFlota: 4 },
  { id: 'eq-soldar', categoria: 'EQUIPO', nombre: 'Planta de soldar', unidad: 'eq.', totalFlota: 5 },
  { id: 'eq-cortadora', categoria: 'EQUIPO', nombre: 'Cortadora de concreto / acero', unidad: 'eq.', totalFlota: 5 },
  { id: 'eq-taladro', categoria: 'EQUIPO', nombre: 'Taladros', unidad: 'eq.', totalFlota: 10 },
  { id: 'eq-soldadora', categoria: 'EQUIPO', nombre: 'Soldadora', unidad: 'eq.', totalFlota: 6 },
];

/** Estado vacío seguro mientras se cargan obras o cuando el usuario no tiene asignaciones. */
export const EMPTY_OBRA_PLACEHOLDER: ObraPortfolioItem = {
  id: '',
  contrato: 'Sin contrato asignado',
  nombre: 'Sin obra seleccionada',
  ubicacion: 'Por definir',
  contratista: 'Sin contratista asignado',
  estado: 'EN_CONFIGURACION',
  avanceFisico: 0,
  avanceProgramado: 0,
  avanceFinanciero: 0,
  fechaInicio: '',
  fechaFinIso: '',
  fechaTermino: '—',
  presupuestoTotal: 0,
  montoLabel: '$0',
  asignados: [],
};

export const VALID_OBRA_STATUSES: readonly ObraStatus[] = [
  'EN_CONFIGURACION',
  'EN_EJECUCION',
  'ALERTA_VACANTE_OPERATIVA',
  'SUSPENDIDA',
  'FINIQUITADA',
];
