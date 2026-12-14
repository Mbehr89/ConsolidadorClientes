/**
 * Payload único para Excel portfolio y export JSON (misma fuente de datos).
 */
import { instrumentKey } from '@/lib/analysis/exposure';
import { detectInconsistencies, type Inconsistency } from '@/lib/analysis/inconsistencies';
import { buildClienteSummaries, type ClienteSummary } from '@/lib/views/cliente-summary';
import { filterBondEventsByViewMode, type BondFlowViewMode } from '@/lib/bonds/flow-regime';
import { reviveBondEventsFromApi } from '@/lib/bonds/revive';
import type { BondPaymentEvent } from '@/lib/bonds/types';
import { normalizeBondTicker } from '@/lib/bonds/ticker-normalize';
import type { BrokerCode, Position } from '@/lib/schema';
import {
  flowIsAfterClose,
  groupCloseLines,
  inferFechaCierre,
  summarizeCloseLines,
  valuePositionAtClose,
  type CloseLine,
} from './close-book';

/** Mismas opciones que el Excel portfolio master. */
export interface ExportPortfolioOptions {
  filename?: string;
  /** MEP de la fecha de cierre. También es el CCL si no se pasa `ccl`. */
  fxUsdArs?: number | null;
  /** CCL de la fecha de cierre, solo para pasar el USD offshore a pesos. */
  ccl?: number | null;
  /** YYYY-MM-DD. Si falta, se infiere de las fechas de extracto. */
  fechaCierre?: string | null;
  bondFlowViewMode?: BondFlowViewMode;
}

export interface SummaryLine {
  category: string;
  totalARS: number;
  totalUSD: number;
  weight: number;
}

export type DupRow = { key: string; description: string };

export type AlertRow = {
  type: string;
  detail: string;
  value: number;
  weight: number;
  level: 'ALTA' | 'MEDIA';
  recommendation: string;
};

export type QcRow = { category: string; detail: string; action: string; severity: string };

export interface PortfolioExecutiveSummary {
  consolidationDate: string;
  exchangeRate: number | null;
  totalARS: number;
  totalUSD: number;
  totalPositions: number;
  totalBrokers: number;
  totalAccounts: number;
  totalTitulars: number;
  positionsARS: number;
  positionsUSD: number;
  positionsEquity: number;
  positionsFixedIncome: number;
  positionsMoneyMarket: number;
  positionsCash: number;
  unclassifiedPositions: number;
  pendingReviewCount: number;
  alertCount: number;
  top10Concentration: number;
}

export interface ConsolidatedInstrumentRow {
  ticker: string;
  instrumentName: string;
  assetType: string;
  sector: string;
  totalQuantity: number;
  priceARS: number;
  priceUSD: number;
  totalARS: number;
  totalUSD: number;
  weight: number;
  brokers: BrokerCode[];
  brokersLabel: string;
}

/** Igual que las pestañas del Excel portfolio master */
export interface PortfolioExportPayload {
  meta: {
    generatedAt: string;
    schemaVersion: '1';
    source: 'consolidador-tenencias';
    excelSheets: readonly string[];
  };
  exportOptions: {
    fxUsdArs: number | null;
    ccl: number | null;
    fechaCierre: string;
    bondFlowViewMode: BondFlowViewMode;
  };
  exchangeRateUsed: number | null;
  close: {
    fechaCierre: string;
    mep: number | null;
    ccl: number | null;
    lines: CloseLine[];
  };
  totals: { totalUSD: number; totalARS: number };
  executiveSummary: PortfolioExecutiveSummary;
  consolidatedInstruments: ConsolidatedInstrumentRow[];
  positions: Position[];
  distribution: {
    byAssetClass: SummaryLine[];
    byFormaLegal: SummaryLine[];
    bySector: SummaryLine[];
    byJurisdiccion: SummaryLine[];
    byLocalVsOffshore: SummaryLine[];
    byPaisEmisor: SummaryLine[];
    byMoneda: SummaryLine[];
    byBroker: SummaryLine[];
  };
  top10InstrumentsByUsd: Array<{
    key: string;
    ticker: string | null;
    descripcion: string;
    clase_activo: string;
    valor_usd: number;
    weightOfPortfolio: number;
  }>;
  qualityControl: {
    inconsistencies: QcRow[];
    alerts: AlertRow[];
    crossBrokerDuplicates: DupRow[];
  };
  porCliente: ClienteSummary[];
  bondCalendar: { configured: boolean; warning: string | null };
  bondFlow: {
    flowRows: { ev: BondPaymentEvent; intereses: number; amortizacion: number }[];
    missingTickers: string[];
    bondTickersInBook: string[];
  };
}

const EXCEL_SHEETS = [
  'Portfolio_Consolidado',
  'Base_Consolidada',
  'Resumen_Ejecutivo',
  'Por_Asset_Class',
  'Por_Asset_Type',
  'Por_Sector',
  'Por_Jurisdiccion',
  'Por_Pais',
  'Por_Moneda',
  'Por_Broker',
  'Control_Calidad',
  'Diccionario',
  'Por_Cliente',
  'Flujo_Bonos',
] as const;

function fechasResumen(positions: Position[]): string {
  const fechas = [...new Set(positions.map((p) => p.fecha_reporte))].sort();
  if (fechas.length === 0) return '—';
  if (fechas.length === 1) return fechas[0]!;
  return `${fechas[0]} → ${fechas[fechas.length - 1]} (${fechas.length} fechas)`;
}

function findCrossBrokerDuplicates(positions: Position[]): DupRow[] {
  const m = new Map<string, { brokers: Set<BrokerCode>; descripcion: string; ticker: string | null }>();
  for (const p of positions) {
    if (p.clase_activo === 'cash' || (p.ticker ?? '').trim().toUpperCase() === 'CASH') continue;
    const k = instrumentKey(p);
    let e = m.get(k);
    if (!e) {
      e = { brokers: new Set(), descripcion: p.descripcion, ticker: p.ticker };
      m.set(k, e);
    }
    e.brokers.add(p.broker);
    if (p.ticker) e.ticker = p.ticker;
  }
  const out: DupRow[] = [];
  for (const [key, e] of m) {
    if (e.brokers.size <= 1) continue;
    out.push({
      key,
      description: e.ticker ? `${e.ticker} — ${e.descripcion.slice(0, 80)}` : e.descripcion.slice(0, 120),
    });
  }
  out.sort((a, b) => a.key.localeCompare(b.key));
  return out;
}

function buildAlertsFromLines(lines: CloseLine[], total: number): AlertRow[] {
  const byInstrument = new Map<string, { usd: number; label: string }>();
  const byIssuer = new Map<string, number>();
  for (const line of lines) {
    if (line.clase === 'cash') continue;
    const inst = byInstrument.get(line.clave) ?? { usd: 0, label: `${line.clave} — ${line.position.descripcion.slice(0, 80)}` };
    inst.usd += line.usd;
    byInstrument.set(line.clave, inst);
    byIssuer.set(line.issuer, (byIssuer.get(line.issuer) ?? 0) + line.usd);
  }
  const out: AlertRow[] = [];
  const push = (type: string, detail: string, usd: number, thresholdPct: number) => {
    const pct = total > 0 ? (usd / total) * 100 : 0;
    if (pct <= thresholdPct) return;
    out.push({
      type,
      detail,
      value: usd,
      weight: total > 0 ? usd / total : 0,
      level: pct >= thresholdPct * 1.5 ? 'ALTA' : 'MEDIA',
      recommendation: 'Revisar exposición y límites de mandato / política de inversión.',
    });
  };
  for (const inst of byInstrument.values()) push('Concentración instrumento', inst.label, inst.usd, 5);
  for (const [issuer, usd] of byIssuer) push('Concentración emisor', issuer, usd, 20);
  out.sort((a, b) => b.value - a.value);
  return out;
}

function dateMismatchRows(lines: CloseLine[], fechaCierre: string): QcRow[] {
  const groups = new Map<string, { n: number; broker: string; fecha: string }>();
  for (const line of lines) {
    const fecha = (line.position.fecha_reporte || '').slice(0, 10);
    if (fecha === fechaCierre) continue;
    const key = `${line.position.broker}|${fecha || '(sin fecha)'}`;
    const g = groups.get(key) ?? { n: 0, broker: line.position.broker, fecha: fecha || '(sin fecha)' };
    g.n += 1;
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => a.broker.localeCompare(b.broker) || a.fecha.localeCompare(b.fecha))
    .map((g) => ({
      category: 'Fecha distinta al cierre',
      detail:
        g.broker === 'GMA' && g.fecha < '2026-01-01'
          ? `${g.broker}: ${g.n} posición(es) con fecha ${g.fecha}. GMA la lee de la columna FechaLocal del extracto. Cierre ${fechaCierre}.`
          : `${g.broker}: ${g.n} posición(es) con fecha ${g.fecha}. Cierre ${fechaCierre}.`,
      action: 'Corregir la fecha de cierre en el encabezado o revisar la fecha del extracto',
      severity: 'Media',
    }));
}

function inconsistencyToQc(inc: Inconsistency): QcRow {
  const sev = inc.severity === 'error' ? 'Alta' : inc.severity === 'warning' ? 'Media' : 'Baja';
  return {
    category: inc.tipo.replace(/_/g, ' '),
    detail: inc.descripcion,
    action: 'Revisar posiciones afectadas y fuentes de datos',
    severity: sev,
  };
}

function computeBondFlowForPortfolio(
  positions: Position[],
  bondEvents: BondPaymentEvent[],
  fechaCierre: string
): {
  flowRows: { ev: BondPaymentEvent; intereses: number; amortizacion: number }[];
  missingTickers: string[];
  bondTickersInBook: string[];
} {
  const bondPositions = positions.filter(
    (p) => p.clase_activo === 'bond' || p.clase_activo === 'on' || p.clase_activo === 'letra'
  );
  const nominalByTicker = new Map<string, number>();
  for (const p of bondPositions) {
    const t = normalizeBondTicker(p.ticker);
    if (!t) continue;
    const n = Number.isFinite(p.cantidad) ? p.cantidad : 0;
    nominalByTicker.set(t, (nominalByTicker.get(t) ?? 0) + n);
  }
  const portfolioBondTickers = new Set([...nominalByTicker.keys()]);
  const calendarTickers = new Set(bondEvents.map((ev) => normalizeBondTicker(ev.asset)).filter(Boolean));
  const missingTickers = [...portfolioBondTickers].filter((t) => !calendarTickers.has(t)).sort();

  const flowRows = bondEvents
    .filter((ev) => portfolioBondTickers.has(normalizeBondTicker(ev.asset)))
    .filter((ev) => flowIsAfterClose(ev.date, fechaCierre))
    .map((ev) => {
      const nominal = nominalByTicker.get(normalizeBondTicker(ev.asset)) ?? 0;
      const intereses = ((ev.couponPer100 ?? 0) / 100) * nominal;
      const amortizacion = ((ev.amortizationPer100 ?? 0) / 100) * nominal;
      return { ev, intereses, amortizacion };
    })
    .sort((a, b) => {
      const t = a.ev.asset.localeCompare(b.ev.asset);
      if (t !== 0) return t;
      return a.ev.date.getTime() - b.ev.date.getTime();
    });

  return {
    flowRows,
    missingTickers,
    bondTickersInBook: [...portfolioBondTickers].sort(),
  };
}

export async function buildPortfolioExportPayload(
  positions: Position[],
  fxUsdArs: number | null,
  bondFlowViewMode: BondFlowViewMode = 'normal',
  close?: { fechaCierre?: string | null; ccl?: number | null; today?: string }
): Promise<PortfolioExportPayload> {
  const mep = fxUsdArs != null && fxUsdArs > 0 ? fxUsdArs : null;
  const ccl = close?.ccl != null && close.ccl > 0 ? close.ccl : mep;
  const fechaCierre =
    (close?.fechaCierre || '').slice(0, 10) || inferFechaCierre(positions, close?.today);
  const lines = positions.map((p) => valuePositionAtClose(p, { mep, ccl, fechaCierre }));
  const totalUSD = lines.reduce((s, l) => s + l.usd, 0);
  const totalARS = lines.reduce((s, l) => s + l.ars, 0);
  const groups = groupCloseLines(lines);

  const fechas = fechasResumen(positions);
  const brokerCodes = new Set(positions.map((p) => p.broker));
  const cuentas = new Set(positions.map((p) => `${p.broker}:${p.cuenta}`));
  const titulares = new Set(positions.map((p) => p.cliente_id));

  const instSumm = summarizeCloseLines(lines, (l) => l.clase, totalUSD);
  const typeSumm = summarizeCloseLines(lines, (l) => l.forma, totalUSD);
  const sectorSumm = summarizeCloseLines(lines, (l) => l.sector, totalUSD);
  const jurisdiccionSumm = summarizeCloseLines(lines, (l) => l.jurisdiccion, totalUSD);
  const paisSumm = summarizeCloseLines(lines, (l) => l.pais, totalUSD);
  const monedaSumm = summarizeCloseLines(lines, (l) => l.economica, totalUSD);
  const brokerSumm = summarizeCloseLines(lines, (l) => l.position.broker, totalUSD);

  const countClase = (c: CloseLine['clase']) => lines.filter((l) => l.clase === c).length;
  const pendingReview = positions.filter((p) => p.warnings.length > 0).length;
  const top10 = groups.slice(0, 10);
  const top10Conc = totalUSD > 0 ? top10.reduce((s, g) => s + g.usd, 0) / totalUSD : 0;

  const inc = detectInconsistencies(positions);
  const alerts = buildAlertsFromLines(lines, totalUSD);
  const duplicates = findCrossBrokerDuplicates(positions);
  const qc: QcRow[] = [...inc.map(inconsistencyToQc), ...dateMismatchRows(lines, fechaCierre)];

  const executiveSummary: PortfolioExecutiveSummary = {
    consolidationDate: fechas,
    exchangeRate: mep,
    totalARS,
    totalUSD,
    totalPositions: positions.length,
    totalBrokers: brokerCodes.size,
    totalAccounts: cuentas.size,
    totalTitulars: titulares.size,
    positionsARS: lines.filter((l) => l.economica === 'ARS').length,
    positionsUSD: lines.filter((l) => l.economica === 'USD').length,
    positionsEquity: countClase('equity') + countClase('etf'),
    positionsFixedIncome: countClase('bond') + countClase('on') + countClase('letra'),
    positionsMoneyMarket: countClase('fund'),
    positionsCash: countClase('cash'),
    unclassifiedPositions: lines.filter((l) => l.forma === 'sin clasificar' || l.clase === 'other').length,
    pendingReviewCount: pendingReview,
    alertCount: alerts.length,
    top10Concentration: top10Conc,
  };

  const consolidatedInstruments: ConsolidatedInstrumentRow[] = groups.map((g) => ({
    ticker: g.clave,
    instrumentName: g.instrumentName,
    assetType: g.clase,
    sector: g.pais,
    totalQuantity: 0,
    priceARS: 0,
    priceUSD: 0,
    totalARS: g.ars,
    totalUSD: g.usd,
    weight: totalUSD > 0 ? g.usd / totalUSD : 0,
    brokers: g.brokers,
    brokersLabel: g.brokers.join(', '),
  }));

  const top10InstrumentsByUsd = top10.map((g) => ({
    key: g.clave,
    ticker: g.clave,
    descripcion: g.instrumentName,
    clase_activo: g.clase,
    valor_usd: g.usd,
    weightOfPortfolio: totalUSD > 0 ? g.usd / totalUSD : 0,
  }));

  const valuedPositions: Position[] = lines.map((l) => ({
    ...l.position,
    valor_mercado_usd: l.usd,
    clase_activo: l.clase,
    pais_emisor: l.pais === 'Sin país' ? null : l.pais,
    tipo_titular: l.tipoTitular,
  }));

  let bondEvents: BondPaymentEvent[] = [];
  let bondCalendarMeta: { configured: boolean; warning: string | null } = { configured: false, warning: null };
  try {
    const res = await fetch('/api/bonds/calendar', { cache: 'no-store' });
    const data = (await res.json()) as {
      events?: Array<Record<string, unknown>>;
      configured?: boolean;
      error?: string;
      message?: string;
    };
    if (res.ok) {
      bondCalendarMeta = {
        configured: data.configured === true,
        warning: data.configured ? null : (data.message ?? 'Calendario de bonos no configurado (BOND_PAYMENTS_URL).'),
      };
      if (data.events?.length) {
        bondEvents = filterBondEventsByViewMode(reviveBondEventsFromApi(data.events), bondFlowViewMode);
      }
    } else {
      bondCalendarMeta.warning = typeof data.error === 'string' ? data.error : 'No se pudo cargar el calendario de bonos.';
    }
  } catch {
    bondCalendarMeta.warning = 'No se pudo obtener el calendario de bonos.';
  }

  const bondFlow = computeBondFlowForPortfolio(positions, bondEvents, fechaCierre);

  return {
    meta: {
      generatedAt: new Date().toISOString(),
      schemaVersion: '1',
      source: 'consolidador-tenencias',
      excelSheets: [...EXCEL_SHEETS],
    },
    exportOptions: {
      fxUsdArs: mep,
      ccl,
      fechaCierre,
      bondFlowViewMode,
    },
    exchangeRateUsed: mep,
    close: { fechaCierre, mep, ccl, lines },
    totals: { totalUSD, totalARS },
    executiveSummary,
    consolidatedInstruments,
    positions,
    distribution: {
      byAssetClass: instSumm,
      byFormaLegal: typeSumm,
      bySector: sectorSumm,
      byJurisdiccion: jurisdiccionSumm,
      byLocalVsOffshore: jurisdiccionSumm,
      byPaisEmisor: paisSumm,
      byMoneda: monedaSumm,
      byBroker: brokerSumm,
    },
    top10InstrumentsByUsd,
    qualityControl: {
      inconsistencies: qc,
      alerts,
      crossBrokerDuplicates: duplicates,
    },
    porCliente: buildClienteSummaries(valuedPositions),
    bondCalendar: bondCalendarMeta,
    bondFlow,
  };
}

function jsonReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  return value;
}

/** Descarga JSON con el mismo contenido estructural que alimenta el Excel portfolio master. */
export async function exportPortfolioJson(positions: Position[], options?: ExportPortfolioOptions): Promise<void> {
  const payload = await buildPortfolioExportPayload(
    positions,
    options?.fxUsdArs ?? null,
    options?.bondFlowViewMode ?? 'normal',
    { fechaCierre: options?.fechaCierre, ccl: options?.ccl }
  );
  const base = (options?.filename?.replace(/\.xlsx$/i, '') ?? `Portfolio_Consolidado_${localDateYmd()}`) + '.json';
  const fname = base.endsWith('.json') ? base : `${base}.json`;
  const blob = new Blob([JSON.stringify(payload, jsonReplacer, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fname;
  a.click();
  URL.revokeObjectURL(url);
}

function localDateYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
