/**
 * Valuación de cierre: un solo USD por posición, el que usa Base_Consolidada
 * y, por SUMIF, el portfolio y las hojas resumen.
 *
 * Offshore: USD = cantidad × precio del extracto (si no hay precio usable, el saldo).
 * El CCL solo pasa ese USD a pesos.
 * Local en pesos: ARS = cantidad × precio del extracto, USD = ARS / MEP.
 * Dólar cable (7000 / 10000) y dólar MEP de cash: la cantidad ya está en USD.
 */
import { isOffshore } from '@/lib/brokers';
import { detectJuridica } from '@/lib/matching/normalize';
import type { BrokerCode, ClaseActivo, Position, TipoTitular } from '@/lib/schema';
import { CCL_CELL, colLetter, MEP_CELL, BASE_SHEET } from './excel-formula-helpers';

export const BASE_COL = {
  broker: 2,
  titular: 3,
  fecha: 5,
  clave: 6,
  clase: 11,
  forma: 12,
  pais: 13,
  economica: 16,
  sector: 17,
  jurisdiccion: 18,
  cantidad: 19,
  precio: 20,
  ars: 25,
  usd: 26,
} as const;

export type CloseMode = 'usd_direct' | 'local_px' | 'local_saldo' | 'native_px' | 'native_saldo';

export interface CloseParams {
  mep: number | null;
  ccl: number | null;
  fechaCierre: string;
}

export interface CloseLine {
  position: Position;
  mode: CloseMode;
  clave: string;
  clase: ClaseActivo;
  forma: string;
  pais: string;
  economica: 'USD' | 'ARS';
  sector: string;
  jurisdiccion: 'Local' | 'Offshore';
  tipoTitular: TipoTitular;
  issuer: string;
  origen: 'precio extracto' | 'saldo';
  usd: number;
  ars: number;
  bookUsd: number;
  bookArs: number;
  mercadoPrecio: number | null;
  mercadoFuente: string;
  mercadoFecha: string;
}

const HARD_USD = new Set([
  'BPOA8',
  'AO27',
  'GD35',
  'TLCTO',
  'YM34O',
  'PQCSO',
  'PLC2O',
  'YFCJO',
]);

const GICS: Record<string, string> = {
  SPY: 'Índices',
  QQQ: 'Índices',
  XLE: 'Energía',
  XLV: 'Salud',
  GLD: 'Materiales',
  SMH: 'Tecnología',
  WQTM: 'Tecnología',
  SPCX: 'Industriales',
  IREN: 'Tecnología',
  MSFT: 'Tecnología',
  MRVL: 'Tecnología',
  NFLX: 'Comunicación',
  TSM: 'Tecnología',
  VST: 'Servicios públicos',
  MU: 'Tecnología',
  YPF: 'Energía',
  NVDA: 'Tecnología',
  MOGMF: 'Materiales',
  NU: 'Financieras',
  MKSI: 'Tecnología',
  MELI: 'Consumo discrecional',
  GOOGL: 'Comunicación',
  META: 'Comunicación',
  GGAL: 'Financieras',
  PBR: 'Energía',
};

const ISSUER: Record<string, string> = {
  YPF: 'YPF',
  YM34O: 'YPF',
  YFCJO: 'YPF',
  GGAL: 'Grupo Financiero Galicia',
  BPOA8: 'BCRA',
  AO27: 'Tesoro Nacional',
  GD35: 'República Argentina',
  TLCTO: 'Telecom Argentina',
  PLC2O: 'Pluspetrol',
  PQCSO: 'Petroquímica Comodoro Rivadavia',
  PBR: 'Petrobras',
  MELI: 'Mercado Libre',
  GOOGL: 'Alphabet',
  META: 'Meta',
  NVDA: 'NVIDIA',
  MSFT: 'Microsoft',
  AMZN: 'Amazon',
  AAPL: 'Apple',
  TSM: 'TSMC',
  NU: 'Nu Holdings',
  NFLX: 'Netflix',
  IREN: 'IREN',
  MOGMF: 'Mogotes Metals',
};

const ADR_RE = /\bADR\b|SPONSORED ADR|SPONS ADR/i;

function normSub(p: Position): string {
  return (p.moneda_subtipo ?? '').trim().toLowerCase().replace(/\s+/g, '_');
}

function tickerOf(p: Position): string {
  return (p.ticker ?? '').trim().toUpperCase();
}

export function isCableCash(p: Position): boolean {
  if (p.clase_activo !== 'cash') return false;
  const sub = normSub(p);
  if (sub === '7000' || sub === '10000' || sub === 'especie_7000' || sub === 'especie_10000' || sub === 'cable') {
    return true;
  }
  return /esp\s*7000|especie\s*7000|especie\s*10000|dolares usa|dólares usa|dolar cable|dólar cable/.test(
    (p.descripcion ?? '').toLowerCase()
  );
}

export function isMepCash(p: Position): boolean {
  if (p.clase_activo !== 'cash') return false;
  const sub = normSub(p);
  if (sub === 'mep' || sub === 'usd_mep') return true;
  return /dolar mep|dólar mep/.test((p.descripcion ?? '').toLowerCase());
}

function isMoneyMarket(p: Position): boolean {
  const sub = normSub(p);
  if (sub.includes('money_market')) return true;
  return /treasury|money market|money mkt/.test((p.descripcion ?? '').toLowerCase());
}

export function cashLabel(p: Position): string {
  if (isMoneyMarket(p)) return 'MM USD';
  if (isCableCash(p)) return 'USD CABLE';
  if (isMepCash(p)) return 'USD MEP';
  if (isOffshore(p.broker) || p.moneda === 'USD') return 'USD CASH';
  return 'ARS';
}

function usablePrice(p: Position): boolean {
  return (
    p.precio_mercado != null &&
    Number.isFinite(p.precio_mercado) &&
    p.precio_mercado !== 0 &&
    Number.isFinite(p.cantidad) &&
    p.cantidad !== 0
  );
}

function modeOf(p: Position): CloseMode {
  if (p.clase_activo === 'cash' && (isCableCash(p) || isMepCash(p))) return 'usd_direct';
  const localPesos = !isOffshore(p.broker) && p.moneda !== 'USD';
  if (localPesos) return usablePrice(p) ? 'local_px' : 'local_saldo';
  return usablePrice(p) ? 'native_px' : 'native_saldo';
}

function claseDe(p: Position): ClaseActivo {
  if (tickerOf(p) === 'MOGMF') return 'equity';
  if ((p.clase_activo as string) === 'cedear') return 'equity';
  return p.clase_activo;
}

function formaDe(p: Position, clase: ClaseActivo): string {
  if (clase === 'cash') return 'cash';
  if (clase === 'etf') return 'ETF';
  if (clase === 'option') return 'opcion';
  if (clase === 'on' || p.forma_legal === 'on_local') return 'ON';
  if (clase === 'letra') return 'soberano';
  if (clase === 'bond') return isOffshore(p.broker) ? 'directa' : 'soberano';
  if (p.forma_legal === 'adr' || ADR_RE.test(p.descripcion ?? '')) return 'ADR';
  if (p.forma_legal === 'cedear') return 'CEDEAR';
  if (clase === 'fund') return 'fondo';
  return 'directa';
}

function paisDe(p: Position, clase: ClaseActivo): string {
  if (tickerOf(p) === 'MOGMF') return 'CA';
  const existing = (p.pais_emisor ?? '').trim();
  if (existing) return existing;
  if (clase === 'cash') return isOffshore(p.broker) ? 'US' : 'AR';
  return 'Sin país';
}

function hardDollar(p: Position): boolean {
  if (HARD_USD.has(tickerOf(p))) return true;
  const sub = normSub(p);
  const fixed = p.clase_activo === 'bond' || p.clase_activo === 'on' || p.clase_activo === 'letra';
  if (fixed && (sub === 'mep' || sub === 'cable' || sub === '7000' || sub === '10000')) return true;
  if (fixed && /u\$s|\busd\b|hard dollar/i.test(p.descripcion ?? '')) return true;
  return false;
}

function economicaDe(p: Position, clase: ClaseActivo): 'USD' | 'ARS' {
  if (isOffshore(p.broker) || p.moneda === 'USD') return 'USD';
  if (clase === 'cash') return cashLabel(p) === 'ARS' ? 'ARS' : 'USD';
  if (hardDollar(p)) return 'USD';
  return 'ARS';
}

function sectorDe(p: Position, clase: ClaseActivo): string {
  if (clase === 'cash') return 'Efectivo';
  if (clase === 'bond' || clase === 'on' || clase === 'letra') return 'Renta fija';
  return GICS[tickerOf(p)] ?? 'Sin sector';
}

export function tipoTitularDe(p: Position): TipoTitular {
  if (p.tipo_titular === 'juridica') return 'juridica';
  const n = (p.titular ?? '').trim().toUpperCase();
  if (detectJuridica(n)) return 'juridica';
  if (/\bBLENDS\b/.test(n) || /\bWONDERGRAM\b/.test(n)) return 'juridica';
  if (p.broker === 'NETX360' && n !== '' && !/\s|,/.test(n)) return 'juridica';
  return 'persona';
}

function issuerDe(p: Position, clase: ClaseActivo): string {
  if (clase === 'cash') return cashLabel(p);
  const t = tickerOf(p);
  if (ISSUER[t]) return ISSUER[t];
  const desc = (p.descripcion ?? '').replace(/\s+/g, ' ').trim();
  return desc ? desc.slice(0, 48) : t || 'Sin emisor';
}

function numLit(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1e8) / 1e8;
  return String(rounded);
}

function mepOk(): string {
  return `AND(ISNUMBER(${MEP_CELL}),${MEP_CELL}>0)`;
}

function cclOk(): string {
  return `AND(ISNUMBER(${CCL_CELL}),${CCL_CELL}>0)`;
}

export function baseUsdFormula(row: number, mode: CloseMode, bookUsd: number): string {
  const q = `${colLetter(BASE_COL.cantidad)}${row}`;
  const p = `${colLetter(BASE_COL.precio)}${row}`;
  const ars = `${colLetter(BASE_COL.ars)}${row}`;
  const usable = `AND(ISNUMBER(${q}),ISNUMBER(${p}),${q}<>0,${p}<>0)`;
  if (mode === 'usd_direct') return `IF(AND(ISNUMBER(${q}),${q}<>0),${q},${numLit(bookUsd)})`;
  if (mode === 'local_px' || mode === 'local_saldo') return `IF(${mepOk()},${ars}/${MEP_CELL},"—")`;
  return `IF(${usable},${q}*${p},${numLit(bookUsd)})`;
}

export function baseArsFormula(row: number, mode: CloseMode, bookArs: number): string {
  const q = `${colLetter(BASE_COL.cantidad)}${row}`;
  const p = `${colLetter(BASE_COL.precio)}${row}`;
  const usd = `${colLetter(BASE_COL.usd)}${row}`;
  const usable = `AND(ISNUMBER(${q}),ISNUMBER(${p}),${q}<>0,${p}<>0)`;
  if (mode === 'local_px' || mode === 'local_saldo') return `IF(${usable},${q}*${p},${numLit(bookArs)})`;
  return `IF(${cclOk()},${usd}*${CCL_CELL},"—")`;
}

export function sumifBase(matchCol: number, criteriaRef: string, valueCol: number): string {
  const m = colLetter(matchCol);
  const v = colLetter(valueCol);
  return `SUMIF('${BASE_SHEET}'!$${m}:$${m},${criteriaRef},'${BASE_SHEET}'!$${v}:$${v})`;
}

export function sumifsBase(valueCol: number, criteria: { col: number; ref: string }[]): string {
  const v = `'${BASE_SHEET}'!$${colLetter(valueCol)}:$${colLetter(valueCol)}`;
  const parts = criteria.map((c) => `'${BASE_SHEET}'!$${colLetter(c.col)}:$${colLetter(c.col)},${c.ref}`);
  return `SUMIFS(${v},${parts.join(',')})`;
}

export function valuePositionAtClose(p: Position, params: CloseParams): CloseLine {
  const mode = modeOf(p);
  const clase = claseDe(p);
  const bookUsd = p.valor_mercado_usd != null && Number.isFinite(p.valor_mercado_usd) ? p.valor_mercado_usd : 0;
  const bookArs = Number.isFinite(p.valor_mercado_local) ? p.valor_mercado_local : 0;
  const usable = usablePrice(p);
  const { usd, ars } = preview(p, mode, params.mep, params.ccl, bookUsd, bookArs, usable);
  let mercadoPrecio: number | null = null;
  let mercadoFuente = '';
  let mercadoFecha = '';
  if ((mode === 'native_px' || mode === 'native_saldo') && usable && p.precio_mercado != null && p.cantidad !== 0) {
    const implied = bookUsd / p.cantidad;
    if (Number.isFinite(implied) && Math.abs(implied - p.precio_mercado) > 0.01) {
      mercadoPrecio = implied;
      mercadoFuente = 'valuación del archivo, no usada';
      mercadoFecha = (p.fecha_reporte || '').slice(0, 10);
    }
  }
  const label = p.clase_activo === 'cash' ? cashLabel(p) : '';
  return {
    position: p,
    mode,
    clave: p.clase_activo === 'cash' ? `${label} · ${p.broker}` : tickerOf(p) || (p.descripcion || 'SIN TICKER').trim(),
    clase,
    forma: formaDe(p, clase),
    pais: paisDe(p, clase),
    economica: economicaDe(p, clase),
    sector: sectorDe(p, clase),
    jurisdiccion: isOffshore(p.broker) ? 'Offshore' : 'Local',
    tipoTitular: tipoTitularDe(p),
    issuer: issuerDe(p, clase),
    origen: mode === 'usd_direct' || mode === 'native_saldo' || mode === 'local_saldo' || !usable ? 'saldo' : 'precio extracto',
    usd,
    ars,
    bookUsd,
    bookArs,
    mercadoPrecio,
    mercadoFuente,
    mercadoFecha,
  };
}

function preview(
  p: Position,
  mode: CloseMode,
  mep: number | null,
  ccl: number | null,
  bookUsd: number,
  bookArs: number,
  usable: boolean
): { usd: number; ars: number } {
  if (mode === 'usd_direct') {
    const usd = Number.isFinite(p.cantidad) && p.cantidad !== 0 ? p.cantidad : bookUsd;
    return { usd, ars: ccl != null && ccl > 0 ? usd * ccl : 0 };
  }
  if (mode === 'local_px' || mode === 'local_saldo') {
    const ars = usable ? p.cantidad * (p.precio_mercado as number) : bookArs;
    return { ars, usd: mep != null && mep > 0 ? ars / mep : 0 };
  }
  const usd = usable ? p.cantidad * (p.precio_mercado as number) : bookUsd;
  return { usd, ars: ccl != null && ccl > 0 ? usd * ccl : 0 };
}

export interface CloseGroup {
  clave: string;
  instrumentName: string;
  clase: string;
  pais: string;
  usd: number;
  ars: number;
  brokers: BrokerCode[];
}

export function groupCloseLines(lines: CloseLine[]): CloseGroup[] {
  const map = new Map<string, CloseGroup & { rank: number }>();
  for (const line of lines) {
    let g = map.get(line.clave);
    if (!g) {
      g = {
        clave: line.clave,
        instrumentName: line.position.descripcion,
        clase: line.clase,
        pais: line.pais,
        usd: 0,
        ars: 0,
        brokers: [],
        rank: -1,
      };
      map.set(line.clave, g);
    }
    g.usd += line.usd;
    g.ars += line.ars;
    if (!g.brokers.includes(line.position.broker)) g.brokers.push(line.position.broker);
    if (line.usd >= g.rank) {
      g.rank = line.usd;
      g.clase = line.clase;
      g.pais = line.pais;
      g.instrumentName = line.position.descripcion;
    }
  }
  return [...map.values()]
    .map(({ rank: _rank, ...g }) => ({ ...g, brokers: [...g.brokers].sort() }))
    .sort((a, b) => b.usd - a.usd || a.clave.localeCompare(b.clave));
}

export function summarizeCloseLines(
  lines: CloseLine[],
  key: (line: CloseLine) => string,
  totalUSD: number
): { category: string; totalARS: number; totalUSD: number; weight: number }[] {
  const map = new Map<string, { usd: number; ars: number }>();
  for (const line of lines) {
    const k = key(line) || 'Sin dato';
    const e = map.get(k) ?? { usd: 0, ars: 0 };
    e.usd += line.usd;
    e.ars += line.ars;
    map.set(k, e);
  }
  return [...map.entries()]
    .map(([category, v]) => ({
      category,
      totalUSD: v.usd,
      totalARS: v.ars,
      weight: totalUSD > 0 ? v.usd / totalUSD : 0,
    }))
    .sort((a, b) => b.totalUSD - a.totalUSD || a.category.localeCompare(b.category));
}

export function localTodayYmd(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Fecha de cierre inicial: la más reciente entre las fechas de extracto
 * cercanas a la más frecuente. Deja afuera la fecha de hoy (carga) y
 * una fecha suelta a más de una semana de esa moda (el 14/12 de IEB).
 */
export function inferFechaCierre(positions: { fecha_reporte: string }[], todayYmd?: string): string {
  const today = todayYmd ?? localTodayYmd();
  const dates = positions
    .map((p) => (p.fecha_reporte || '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (dates.length === 0) return today;
  const notToday = dates.filter((d) => d !== today);
  const pool = notToday.length > 0 ? notToday : dates;
  const counts = new Map<string, number>();
  for (const d of pool) counts.set(d, (counts.get(d) ?? 0) + 1);
  let mode = pool[0]!;
  let modeN = 0;
  for (const [d, n] of counts) {
    if (n > modeN || (n === modeN && d > mode)) {
      mode = d;
      modeN = n;
    }
  }
  const modeMs = Date.parse(`${mode}T00:00:00Z`);
  const kept = [...counts.keys()].filter((d) => {
    const delta = (Date.parse(`${d}T00:00:00Z`) - modeMs) / 86400000;
    return delta <= 7 && delta >= -45;
  });
  const use = kept.length > 0 ? kept : [mode];
  return [...use].sort().at(-1)!;
}

export function utcYmd(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function flowIsAfterClose(date: Date, fechaCierre: string): boolean {
  if (!fechaCierre) return true;
  return utcYmd(date) > fechaCierre;
}

export function ymdToLocalDate(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function excelDateFromUtc(d: Date): Date {
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
