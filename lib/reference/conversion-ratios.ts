import { ADR_CATALOG, CEDEAR_CATALOG } from '@/lib/reference/adr-cedear-catalog';

export type ConversionTipo = 'cedear' | 'adr';
export type ConversionFuente = 'referencia' | 'importado' | 'sin_dato';

export interface ConversionRatio {
  tipo: ConversionTipo;
  ticker_local: string;
  ticker_exterior: string;
  nombre: string;
  pais: string | null;
  unidades_locales: number | null;
  unidades_exterior: number | null;
  notas: string;
  fuente: ConversionFuente;
}

/** Fila persistida: solo ratios cargados por import. El catálogo de referencia vive en código. */
export interface ImportedConversion {
  tipo: ConversionTipo;
  ticker_local: string;
  ticker_exterior: string;
  nombre: string;
  pais: string | null;
  unidades_locales: number;
  unidades_exterior: number;
  notas: string;
  fuente: 'importado';
  fecha: string;
}

interface RatioSeed {
  unidades_locales: number;
  unidades_exterior: number;
  notas?: string;
}

/**
 * CEDEARs por papel del exterior, listados BYMA al 30/11/2026 (Comafi / Caja de Valores).
 * Clave = ticker local del CEDEAR.
 * [unidades_locales, unidades_exterior]: 20 y 1 = 20 CEDEARs equivalen a 1 acción afuera.
 */
const CEDEAR_RATIO_SEED: Record<string, RatioSeed> = {
  AAPL: { unidades_locales: 20, unidades_exterior: 1 },
  ABBV: { unidades_locales: 10, unidades_exterior: 1 },
  ABNB: { unidades_locales: 15, unidades_exterior: 1 },
  ABT: { unidades_locales: 4, unidades_exterior: 1 },
  ADBE: { unidades_locales: 44, unidades_exterior: 1 },
  AMD: { unidades_locales: 10, unidades_exterior: 1 },
  AMGN: { unidades_locales: 30, unidades_exterior: 1 },
  AMZN: { unidades_locales: 144, unidades_exterior: 1 },
  ASML: { unidades_locales: 146, unidades_exterior: 1 },
  AVGO: { unidades_locales: 39, unidades_exterior: 1 },
  BA: { unidades_locales: 24, unidades_exterior: 1 },
  BABA: { unidades_locales: 9, unidades_exterior: 1 },
  BAC: { unidades_locales: 4, unidades_exterior: 1 },
  BIDU: { unidades_locales: 11, unidades_exterior: 1 },
  BRKB: { unidades_locales: 22, unidades_exterior: 1 },
  C: { unidades_locales: 3, unidades_exterior: 1 },
  CAT: { unidades_locales: 20, unidades_exterior: 1 },
  COIN: { unidades_locales: 27, unidades_exterior: 1 },
  COST: { unidades_locales: 48, unidades_exterior: 1 },
  CRM: { unidades_locales: 18, unidades_exterior: 1 },
  CRWD: { unidades_locales: 79, unidades_exterior: 1 },
  CSCO: { unidades_locales: 5, unidades_exterior: 1 },
  CVX: { unidades_locales: 16, unidades_exterior: 1 },
  DE: { unidades_locales: 40, unidades_exterior: 1 },
  DIS: {
    unidades_locales: 12,
    unidades_exterior: 1,
    notas: 'En BYMA el CEDEAR figura como DISN.',
  },
  GE: { unidades_locales: 8, unidades_exterior: 1 },
  GILD: { unidades_locales: 4, unidades_exterior: 1 },
  GLOB: { unidades_locales: 18, unidades_exterior: 1 },
  GOOGL: { unidades_locales: 58, unidades_exterior: 1 },
  GS: { unidades_locales: 13, unidades_exterior: 1 },
  HD: { unidades_locales: 32, unidades_exterior: 1 },
  IBM: { unidades_locales: 15, unidades_exterior: 1 },
  INTC: { unidades_locales: 5, unidades_exterior: 1 },
  JNJ: { unidades_locales: 15, unidades_exterior: 1 },
  JPM: { unidades_locales: 15, unidades_exterior: 1 },
  KO: { unidades_locales: 5, unidades_exterior: 1 },
  LLY: { unidades_locales: 56, unidades_exterior: 1 },
  MA: { unidades_locales: 33, unidades_exterior: 1 },
  MCD: { unidades_locales: 24, unidades_exterior: 1 },
  MELI: { unidades_locales: 120, unidades_exterior: 1 },
  META: { unidades_locales: 24, unidades_exterior: 1 },
  MMM: { unidades_locales: 10, unidades_exterior: 1 },
  MRK: { unidades_locales: 5, unidades_exterior: 1 },
  MSFT: { unidades_locales: 30, unidades_exterior: 1 },
  NEM: { unidades_locales: 3, unidades_exterior: 1 },
  NFLX: { unidades_locales: 48, unidades_exterior: 1 },
  NIO: { unidades_locales: 4, unidades_exterior: 1 },
  NKE: { unidades_locales: 12, unidades_exterior: 1 },
  NU: { unidades_locales: 2, unidades_exterior: 1 },
  NVDA: { unidades_locales: 24, unidades_exterior: 1 },
  ORCL: { unidades_locales: 3, unidades_exterior: 1 },
  PBR: { unidades_locales: 1, unidades_exterior: 1 },
  PEP: { unidades_locales: 18, unidades_exterior: 1 },
  PFE: { unidades_locales: 4, unidades_exterior: 1 },
  PG: { unidades_locales: 15, unidades_exterior: 1 },
  PLTR: { unidades_locales: 3, unidades_exterior: 1 },
  PYPL: { unidades_locales: 8, unidades_exterior: 1 },
  QCOM: { unidades_locales: 11, unidades_exterior: 1 },
  SBUX: { unidades_locales: 12, unidades_exterior: 1 },
  SE: { unidades_locales: 32, unidades_exterior: 1 },
  SHOP: { unidades_locales: 107, unidades_exterior: 1 },
  SNOW: { unidades_locales: 30, unidades_exterior: 1 },
  SONY: { unidades_locales: 8, unidades_exterior: 1 },
  SPOT: { unidades_locales: 28, unidades_exterior: 1 },
  T: { unidades_locales: 3, unidades_exterior: 1 },
  TM: { unidades_locales: 15, unidades_exterior: 1 },
  TSLA: { unidades_locales: 15, unidades_exterior: 1 },
  TSM: { unidades_locales: 9, unidades_exterior: 1 },
  UBER: { unidades_locales: 2, unidades_exterior: 1 },
  UNH: { unidades_locales: 33, unidades_exterior: 1 },
  V: { unidades_locales: 18, unidades_exterior: 1 },
  VALE: { unidades_locales: 2, unidades_exterior: 1 },
  VIST: { unidades_locales: 3, unidades_exterior: 1 },
  VZ: { unidades_locales: 4, unidades_exterior: 1 },
  WFC: { unidades_locales: 5, unidades_exterior: 1 },
  WMT: { unidades_locales: 18, unidades_exterior: 1 },
  XOM: { unidades_locales: 10, unidades_exterior: 1 },
  ARKK: { unidades_locales: 10, unidades_exterior: 1 },
  DIA: { unidades_locales: 20, unidades_exterior: 1 },
  EEM: { unidades_locales: 5, unidades_exterior: 1 },
  EWZ: { unidades_locales: 2, unidades_exterior: 1 },
  GLD: { unidades_locales: 50, unidades_exterior: 1 },
  IWM: { unidades_locales: 10, unidades_exterior: 1 },
  QQQ: { unidades_locales: 20, unidades_exterior: 1 },
  SLV: { unidades_locales: 6, unidades_exterior: 1 },
  SPY: { unidades_locales: 60, unidades_exterior: 1 },
  XLE: { unidades_locales: 2, unidades_exterior: 1 },
  XLF: { unidades_locales: 2, unidades_exterior: 1 },
};

/**
 * Acciones locales por ADR. Solo ratios con fuente de 2026.
 * Clave = ticker del ADR.
 */
const ADR_RATIO_SEED: Record<string, RatioSeed> = {
  BBAR: { unidades_locales: 3, unidades_exterior: 1, notas: '1 ADR = 3 acciones BBAR.' },
  BMA: { unidades_locales: 10, unidades_exterior: 1, notas: '1 ADR = 10 acciones BMA.' },
  GGAL: { unidades_locales: 10, unidades_exterior: 1, notas: '1 ADR = 10 acciones clase B.' },
  LOMA: { unidades_locales: 5, unidades_exterior: 1, notas: '1 ADR = 5 acciones LOMA.' },
  PAM: { unidades_locales: 25, unidades_exterior: 1, notas: '1 ADR PAM = 25 acciones PAMP.' },
  SUPV: { unidades_locales: 5, unidades_exterior: 1, notas: '1 ADR = 5 acciones clase B.' },
  VIST: { unidades_locales: 1, unidades_exterior: 1, notas: '1 ADR = 1 acción local. El CEDEAR es otra fila.' },
  YPF: {
    unidades_locales: 10,
    unidades_exterior: 1,
    notas: 'Desde el 4/8/2026, 1 ADR = 10 acciones clase D (YPFD).',
  },
};

export function conversionKey(row: {
  tipo: string;
  ticker_local: string;
  ticker_exterior: string;
}): string {
  return `${row.tipo}|${row.ticker_local.trim().toUpperCase()}|${row.ticker_exterior.trim().toUpperCase()}`;
}

function qtyLabel(n: number): string {
  return Number.isInteger(n) ? String(n) : String(n);
}

export function formatEquivalencia(row: ConversionRatio): string {
  if (row.unidades_locales == null || row.unidades_exterior == null) return 'Sin ratio';
  const nLocal = qtyLabel(row.unidades_locales);
  const nExt = qtyLabel(row.unidades_exterior);
  if (row.tipo === 'cedear') {
    const localWord = row.unidades_locales === 1 ? 'CEDEAR' : 'CEDEARs';
    const extWord = row.unidades_exterior === 1 ? 'acción o cuota afuera' : 'acciones o cuotas afuera';
    return `${nLocal} ${localWord} ${row.ticker_local} = ${nExt} ${extWord} ${row.ticker_exterior}`;
  }
  const localWord = row.unidades_locales === 1 ? 'acción local' : 'acciones locales';
  const extWord = row.unidades_exterior === 1 ? 'ADR' : 'ADRs';
  return `${nLocal} ${localWord} ${row.ticker_local} = ${nExt} ${extWord} ${row.ticker_exterior}`;
}

export function buildConversionCatalog(imported: readonly ImportedConversion[]): ConversionRatio[] {
  const rows: ConversionRatio[] = [];

  for (const cedear of CEDEAR_CATALOG) {
    const seed = CEDEAR_RATIO_SEED[cedear.ticker];
    rows.push({
      tipo: 'cedear',
      ticker_local: cedear.ticker,
      ticker_exterior: cedear.subyacente,
      nombre: cedear.nombre,
      pais: cedear.pais,
      unidades_locales: seed?.unidades_locales ?? null,
      unidades_exterior: seed?.unidades_exterior ?? null,
      notas: seed?.notas ?? '',
      fuente: seed ? 'referencia' : 'sin_dato',
    });
  }

  for (const adr of ADR_CATALOG) {
    if (!adr.ticker_local) continue;
    const seed = ADR_RATIO_SEED[adr.ticker];
    rows.push({
      tipo: 'adr',
      ticker_local: adr.ticker_local,
      ticker_exterior: adr.ticker,
      nombre: adr.nombre,
      pais: adr.pais,
      unidades_locales: seed?.unidades_locales ?? null,
      unidades_exterior: seed?.unidades_exterior ?? null,
      notas: seed?.notas ?? '',
      fuente: seed ? 'referencia' : 'sin_dato',
    });
  }

  const byKey = new Map(rows.map((row) => [conversionKey(row), row]));
  for (const item of imported) {
    const key = conversionKey(item);
    const base = byKey.get(key);
    byKey.set(key, {
      tipo: item.tipo,
      ticker_local: item.ticker_local.trim().toUpperCase(),
      ticker_exterior: item.ticker_exterior.trim().toUpperCase(),
      nombre: item.nombre.trim() || base?.nombre || item.ticker_local,
      pais: item.pais ?? base?.pais ?? null,
      unidades_locales: item.unidades_locales,
      unidades_exterior: item.unidades_exterior,
      notas: item.notas,
      fuente: 'importado',
    });
  }

  return [...byKey.values()].sort((a, b) => {
    if (a.tipo !== b.tipo) return a.tipo === 'cedear' ? -1 : 1;
    return a.ticker_local.localeCompare(b.ticker_local);
  });
}
