/**
 * Generador de Excel tipo “master” (ExcelJS) — hojas formateadas, colores, validaciones ligeras.
 * Los datos se derivan de `Position[]` del consolidador.
 */
import ExcelJS from 'exceljs';
import { BROKERS } from '@/lib/brokers';
import {
  buildPortfolioExportPayload,
  type ExportPortfolioOptions,
  type SummaryLine,
  type DupRow,
  type AlertRow,
  type QcRow,
} from './portfolio-export-payload';
import type { BondFlowViewMode } from '@/lib/bonds/flow-regime';
import type { BondPaymentEvent } from '@/lib/bonds/types';
import { normalizeBondTicker } from '@/lib/bonds/ticker-normalize';
import type { BrokerCode, Position } from '@/lib/schema';
import type { ClienteSummary } from '@/lib/views/cliente-summary';
import {
  BASE_SHEET,
  CCL_CELL,
  cellRef,
  cellRefRel,
  colLetter,
  FECHA_CIERRE_CELL,
  MEP_CELL,
  pctOfTotalExpr,
  PORTFOLIO_SHEET,
  registerTcNamedRange,
  setFormula,
  type PortfolioSheetMeta,
} from './excel-formula-helpers';
import {
  BASE_COL,
  baseArsFormula,
  baseUsdFormula,
  excelDateFromUtc,
  sumifBase,
  sumifsBase,
  ymdToLocalDate,
  type CloseLine,
} from './close-book';

const ALL_BROKER_CODES: BrokerCode[] = ['MS', 'NETX360', 'GMA', 'IEB'];

// ── Paleta (alineada al ejemplo de referencia) ───────────────────────
const COLORS = {
  violet: 'FF6B3FA0',
  violetDark: 'FF4A2C6E',
  violetLight: 'FF9B7BC7',
  cream: 'FFFDF6EC',
  gold: 'FFD4A843',
  terracotta: 'FFC75B39',
  peach: 'FFF5C6AA',
  lavender: 'FFD8C4E8',
  white: 'FFFFFFFF',
  headerBg: 'FF4A2C6E',
  headerFont: 'FFFFFFFF',
  altRow: 'FFF8F4FF',
  alertHigh: 'FFFF4444',
  alertMed: 'FFFFAA00',
  alertLow: 'FF44AA44',
  yellowInput: 'FFFFFF00',
  cyanDuplicate: 'FFE0FFFF',
};

const HEADER_STYLE: Partial<ExcelJS.Style> = {
  font: { bold: true, color: { argb: COLORS.headerFont }, size: 11, name: 'Calibri' },
  fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.headerBg } },
  alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
  border: {
    top: { style: 'thin', color: { argb: COLORS.violetLight } },
    bottom: { style: 'thin', color: { argb: COLORS.violetLight } },
  },
};

const TITLE_STYLE: Partial<ExcelJS.Style> = {
  font: { bold: true, size: 16, color: { argb: COLORS.violetDark }, name: 'Calibri' },
};

const SUBTITLE_STYLE: Partial<ExcelJS.Style> = {
  font: { size: 11, color: { argb: COLORS.violet }, name: 'Calibri' },
};

function tabArgb(hex: string): { argb: string } {
  return { argb: hex.startsWith('FF') && hex.length === 8 ? hex : `FF${hex.replace(/^#/, '')}` };
}

function localDateYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Escribe el libro y dispara la descarga en el navegador.
 */
export async function exportPortfolioWorkbook(
  positions: Position[],
  options?: ExportPortfolioOptions
): Promise<void> {
  const filename = (options?.filename?.replace(/(\.xlsx)?$/i, '') ?? `Portfolio_Consolidado_Master_${localDateYmd()}`) + '.xlsx';
  const buffer = await buildPortfolioWorkbookBuffer(
    positions,
    options?.fxUsdArs ?? null,
    options?.bondFlowViewMode ?? 'normal',
    { fechaCierre: options?.fechaCierre, ccl: options?.ccl }
  );
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function buildPortfolioWorkbookBuffer(
  positions: Position[],
  fxUsdArs: number | null,
  bondFlowViewMode: BondFlowViewMode = 'normal',
  close?: { fechaCierre?: string | null; ccl?: number | null; today?: string }
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'consolidador-tenencias';
  workbook.created = new Date();

  const payload = await buildPortfolioExportPayload(positions, fxUsdArs, bondFlowViewMode, close);
  const tc = payload.exchangeRateUsed;
  const ccl = payload.close.ccl;
  const totalUSD = payload.totals.totalUSD;
  const consolidated = payload.consolidatedInstruments;
  const executiveSummary = payload.executiveSummary;

  const portfolioMeta = buildPortfolioConsolidado(
    workbook,
    consolidated,
    executiveSummary,
    totalUSD,
    tc,
    ccl,
    payload.close.fechaCierre
  );
  registerTcNamedRange(workbook);
  buildBaseConsolidada(workbook, payload.close.lines);
  buildResumenEjecutivo(workbook, executiveSummary, tc, ccl, portfolioMeta);

  const dist = payload.distribution;
  const classMeta = buildSummarySheet(workbook, 'Por_Asset_Class', 'Distribución por Clase de Activo', dist.byAssetClass, BASE_COL.clase);
  const typeMeta = buildSummarySheet(workbook, 'Por_Asset_Type', 'Distribución por Forma', dist.byFormaLegal, BASE_COL.forma);
  const sectorMeta = buildSummarySheet(workbook, 'Por_Sector', 'Distribución por sector GICS', dist.bySector, BASE_COL.sector);
  const jurisMeta = buildSummarySheet(workbook, 'Por_Jurisdiccion', 'Custodio local vs offshore', dist.byJurisdiccion, BASE_COL.jurisdiccion);
  const paisMeta = buildSummarySheet(workbook, 'Por_Pais', 'Distribución por País de Emisor', dist.byPaisEmisor, BASE_COL.pais);
  const monedaMeta = buildSummarySheet(workbook, 'Por_Moneda', 'Moneda económica (hard-dollar en USD)', dist.byMoneda, BASE_COL.economica);
  const brokerMeta = buildSummarySheet(workbook, 'Por_Broker', 'Distribución por Broker / Custodio', dist.byBroker, BASE_COL.broker);

  const qc = payload.qualityControl.inconsistencies;
  const alerts = payload.qualityControl.alerts;
  const duplicates = payload.qualityControl.crossBrokerDuplicates;

  buildControlCalidad(workbook, qc, alerts, duplicates, portfolioMeta, payload.close.lines.length, totalUSD, [
    classMeta,
    typeMeta,
    sectorMeta,
    jurisMeta,
    paisMeta,
    monedaMeta,
    brokerMeta,
  ]);
  buildDiccionario(workbook, tc, ccl, payload.close.fechaCierre);
  buildPorClienteSheet(workbook, payload.porCliente, totalUSD);

  buildFlujoBonosSheet(workbook, positions, payload.bondFlow, payload.bondCalendar, bondFlowViewMode);

  const buf = await workbook.xlsx.writeBuffer();
  if (buf instanceof ArrayBuffer) return buf;
  return new Uint8Array(buf).buffer;
}

function buildPortfolioConsolidado(
  workbook: ExcelJS.Workbook,
  consolidated: {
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
  }[],
  summary: {
    consolidationDate: string;
    totalBrokers: number;
    totalTitulars: number;
    totalARS: number;
    totalUSD: number;
    exchangeRate: number | null;
  },
  _totalBookUsd: number,
  mep: number | null,
  ccl: number | null,
  fechaCierre: string
): PortfolioSheetMeta {
  const ws = workbook.addWorksheet('Portfolio_Consolidado', { properties: { tabColor: tabArgb(COLORS.violet) } });
  const colArs = 5;
  const colUsd = 6;
  const colPct = 7;
  const usdLetter = 'F';

  ws.mergeCells('A1:H1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'PORTFOLIO CONSOLIDADO POR ACTIVO';
  Object.assign(titleCell, TITLE_STYLE);

  const inputFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: COLORS.yellowInput } };
  ws.getCell('A2').value = 'Fecha de cierre';
  const fechaCell = ws.getCell('B2');
  const fecha = ymdToLocalDate(fechaCierre);
  fechaCell.value = fecha ?? fechaCierre;
  fechaCell.fill = inputFill;
  fechaCell.numFmt = 'DD/MM/YYYY';
  fechaCell.font = { bold: true, size: 12 };
  ws.getCell('C2').value = 'MEP';
  const mepCell = ws.getCell('D2');
  mepCell.fill = inputFill;
  mepCell.font = { bold: true, size: 12 };
  mepCell.numFmt = '#,##0.00';
  if (mep != null && mep > 0) mepCell.value = mep;
  ws.getCell('E2').value = 'CCL';
  const cclCell = ws.getCell('F2');
  cclCell.fill = inputFill;
  cclCell.font = { bold: true, size: 12 };
  cclCell.numFmt = '#,##0.00';
  if (ccl != null && ccl > 0) cclCell.value = ccl;
  ws.getCell('G2').value = 'Fuente';
  const fuenteCell = ws.getCell('H2');
  fuenteCell.value = 'MEP y CCL de la fecha de cierre';
  fuenteCell.fill = inputFill;

  ws.mergeCells('A3:H3');
  ws.getCell('A3').value =
    `USD = precio del extracto × cantidad (Base_Consolidada). Offshore no usa tipo de cambio; el CCL solo pasa a pesos. Local: un MEP. El dólar cable 7000 es USD directo. Editá fecha, MEP y CCL en la fila 2. Extractos: ${summary.consolidationDate} | ${summary.totalBrokers} brokers | ${summary.totalTitulars} titulares.`;
  ws.getCell('A3').font = { italic: true, size: 9, color: { argb: 'FF888888' } };

  const headers = [
    'Ticker',
    'Instrumento',
    'Tipo',
    'País emisor',
    'Valuación (ARS)',
    'Valuación (USD)',
    '% Tenencia',
    'Brokers',
  ];
  ws.addRow([]);
  ws.addRow(headers);
  const hRow = ws.getRow(5);
  hRow.eachCell((cell) => {
    Object.assign(cell, HEADER_STYLE);
  });

  const dataStartRow = 6;
  consolidated.forEach((c, idx) => {
    const row = ws.addRow([
      c.ticker,
      c.instrumentName,
      c.assetType,
      c.sector,
      null,
      null,
      null,
      c.brokersLabel,
    ]);
    const r = row.number ?? dataStartRow + idx;
    setFormula(row.getCell(colArs), sumifBase(BASE_COL.clave, `A${r}`, BASE_COL.ars), c.totalARS);
    setFormula(row.getCell(colUsd), sumifBase(BASE_COL.clave, `A${r}`, BASE_COL.usd), c.totalUSD);

    if (idx % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.altRow } };
      });
    }
    if (c.brokers.length > 1) {
      row.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.cyanDuplicate } };
      });
    }
  });

  const dataEndRow = dataStartRow + Math.max(consolidated.length, 1) - 1;
  const totalRowNum = consolidated.length > 0 ? dataEndRow + 1 : dataStartRow + 1;
  const totalRow = ws.addRow(['TOTAL PORTFOLIO', '', '', '', null, null, null, '']);
  totalRow.eachCell((cell) => {
    cell.font = { bold: true, size: 12, color: { argb: COLORS.violetDark } };
  });
  if (consolidated.length > 0) {
    setFormula(
      totalRow.getCell(colArs),
      `SUM(E${dataStartRow}:E${dataEndRow})`,
      summary.totalARS
    );
    setFormula(totalRow.getCell(colUsd), `SUM(F${dataStartRow}:F${dataEndRow})`, summary.totalUSD);
  } else {
    totalRow.getCell(colArs).value = 0;
    totalRow.getCell(colUsd).value = 0;
  }
  setFormula(totalRow.getCell(colPct), consolidated.length > 0 ? `SUM(G${dataStartRow}:G${dataEndRow})` : '0', 1);

  for (let r = dataStartRow; r <= dataEndRow; r++) {
    setFormula(
      ws.getCell(r, colPct),
      pctOfTotalExpr(usdLetter, r, totalRowNum, usdLetter),
      consolidated[r - dataStartRow]?.weight
    );
  }

  ws.columns = [
    { width: 16 },
    { width: 40 },
    { width: 16 },
    { width: 14 },
    { width: 20 },
    { width: 18 },
    { width: 12 },
    { width: 28 },
    { width: 14 },
  ];

  for (let i = dataStartRow; i <= totalRowNum; i++) {
    ws.getCell(i, colArs).numFmt = '#,##0.00';
    ws.getCell(i, colUsd).numFmt = '#,##0.00';
    ws.getCell(i, colPct).numFmt = '0.0000%';
  }

  return {
    dataStartRow,
    dataEndRow: consolidated.length > 0 ? dataEndRow : dataStartRow,
    totalRow: totalRowNum,
    colArs,
    colUsd,
  };
}

function buildBaseConsolidada(workbook: ExcelJS.Workbook, lines: CloseLine[]) {
  const ws = workbook.addWorksheet(BASE_SHEET, { properties: { tabColor: tabArgb(COLORS.violet) } });

  const headers = [
    'N°',
    'Broker',
    'Titular',
    'Cuenta',
    'Fecha Reporte',
    'Clave',
    'Ticker',
    'ISIN',
    'CUSIP',
    'Nombre / Descripción',
    'Clase',
    'Forma',
    'País Emisor',
    'Moneda',
    'Subtipo',
    'Moneda económica',
    'Sector',
    'Jurisdicción',
    'Cantidad',
    'Precio extracto',
    'Precio mercado',
    'Fuente precio mercado',
    'Fecha precio mercado',
    'Origen valor',
    'ARS',
    'USD',
    'Accrued USD',
    'Warnings',
    'Archivo / fila',
  ];

  const hRow = ws.addRow(headers);
  hRow.eachCell((cell) => {
    Object.assign(cell, HEADER_STYLE);
  });

  lines.forEach((line, idx) => {
    const p = line.position;
    const rowNum = idx + 2;
    const fecha = ymdToLocalDate((p.fecha_reporte || '').slice(0, 10));
    const mercadoFecha = line.mercadoFecha ? ymdToLocalDate(line.mercadoFecha) : null;
    const row = ws.addRow([
      idx + 1,
      p.broker,
      p.titular,
      p.cuenta,
      fecha ?? (p.fecha_reporte || ''),
      line.clave,
      p.ticker ?? '',
      p.isin ?? '',
      p.cusip ?? '',
      p.descripcion,
      line.clase,
      line.forma,
      line.pais,
      p.moneda,
      p.moneda_subtipo ?? '',
      line.economica,
      line.sector,
      line.jurisdiccion,
      p.cantidad,
      p.precio_mercado ?? 0,
      line.mercadoPrecio ?? '',
      line.mercadoFuente,
      mercadoFecha ?? '',
      line.origen,
      null,
      null,
      p.accrued_interest_usd ?? '',
      p.warnings.join('; '),
      `${p.source_file} #${p.source_row}`,
    ]);
    if (fecha) row.getCell(BASE_COL.fecha).numFmt = 'DD/MM/YYYY';
    if (mercadoFecha) row.getCell(23).numFmt = 'DD/MM/YYYY';
    setFormula(row.getCell(BASE_COL.ars), baseArsFormula(rowNum, line.mode, line.bookArs), line.ars);
    setFormula(row.getCell(BASE_COL.usd), baseUsdFormula(rowNum, line.mode, line.bookUsd), line.usd);
    row.getCell(BASE_COL.ars).numFmt = '#,##0.00';
    row.getCell(BASE_COL.usd).numFmt = '#,##0.00';
    row.getCell(BASE_COL.cantidad).numFmt = '#,##0.00';
    row.getCell(BASE_COL.precio).numFmt = '#,##0.00';
  });

  ws.columns.forEach((col, idx) => {
    col.width = Math.min(Math.max(headers[idx]?.length ?? 10, 12), 42);
  });
  ws.views = [{ state: 'frozen', xSplit: 4, ySplit: 1 }];
}

function buildResumenEjecutivo(
  workbook: ExcelJS.Workbook,
  summary: {
    consolidationDate: string;
    totalARS: number;
    totalUSD: number;
    exchangeRate: number | null;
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
  },
  mep: number | null,
  ccl: number | null,
  portfolioMeta: PortfolioSheetMeta
) {
  const ws = workbook.addWorksheet('Resumen_Ejecutivo', { properties: { tabColor: tabArgb(COLORS.gold) } });

  ws.mergeCells('A1:B1');
  ws.getCell('A1').value = 'RESUMEN EJECUTIVO - PORTFOLIO CONSOLIDADO';
  Object.assign(ws.getCell('A1'), TITLE_STYLE);

  const rateTxt =
    mep != null
      ? mep.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
      : '— (sin MEP)';
  const cclTxt =
    ccl != null
      ? ccl.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
      : '—';
  ws.getCell('A2').value = `Fecha de consolidación: ${summary.consolidationDate} | MEP: ${rateTxt} | CCL: ${cclTxt}`;
  Object.assign(ws.getCell('A2'), SUBTITLE_STYLE);

  const portfolioTotalUsdRef = cellRef(portfolioMeta.totalRow, portfolioMeta.colUsd, PORTFOLIO_SHEET);
  const portfolioTotalArsRef = cellRefRel(portfolioMeta.totalRow, portfolioMeta.colArs, PORTFOLIO_SHEET);

  const kpis: [string, string | number][] = [
    ['Total Portfolio (ARS)', summary.totalARS],
    ['Total Portfolio (USD)', summary.totalUSD],
    ['MEP (local)', mep ?? '—'],
    ['CCL (offshore a pesos)', ccl ?? '—'],
    ['Cantidad de Posiciones', summary.totalPositions],
    ['Cantidad de Brokers', summary.totalBrokers],
    ['Cantidad de Cuentas', summary.totalAccounts],
    ['Cantidad de Titulares', summary.totalTitulars],
    ['Posiciones c/moneda ARS o subtipo (aprox.)', summary.positionsARS],
    ['Posiciones en moneda USD', summary.positionsUSD],
    ['Posiciones equity / etf (aprox.)', summary.positionsEquity],
    ['Posiciones renta fija (aprox.)', summary.positionsFixedIncome],
    ['Posiciones fondos (aprox.)', summary.positionsMoneyMarket],
    ['Posiciones Cash', summary.positionsCash],
    ['Clase «other» (aprox.)', summary.unclassifiedPositions],
    ['Con warnings (revisar)', summary.pendingReviewCount],
    ['Alertas concentración (instrumento 5% / emisor 20%)', summary.alertCount],
    ['Concentración Top 10 (instrumento)', summary.top10Concentration],
  ];

  ws.addRow([]);
  const hdr = ws.addRow(['KPI', 'Valor']);
  hdr.eachCell((cell) => {
    Object.assign(cell, HEADER_STYLE);
  });

  kpis.forEach(([label, value]) => {
    const row = ws.addRow([label, value]);
    const r = row.number ?? ws.rowCount;
    const s = String(label);
    if (s.startsWith('Total Portfolio (ARS)')) {
      setFormula(row.getCell(2), portfolioTotalArsRef, summary.totalARS);
    }
    if (s.startsWith('Total Portfolio (USD)')) {
      setFormula(row.getCell(2), portfolioTotalUsdRef, summary.totalUSD);
    }
    if (s === 'MEP (local)') {
      setFormula(row.getCell(2), MEP_CELL, mep ?? undefined);
    }
    if (s === 'CCL (offshore a pesos)') {
      setFormula(row.getCell(2), CCL_CELL, ccl ?? undefined);
    }
  });

  ws.getColumn(1).width = 40;
  ws.getColumn(2).width = 28;

  const lastKpiRow = ws.lastRow?.number ?? hdr.number;
  for (let r = hdr.number + 1; r <= lastKpiRow; r++) {
    const label = ws.getCell(r, 1).value;
    if (label == null) continue;
    const s = String(label);
    if (s.startsWith('Total Portfolio (ARS)') || s.startsWith('Total Portfolio (USD)')) {
      ws.getCell(r, 2).numFmt = '#,##0.00';
    }
    if (s === 'MEP (local)' || s === 'CCL (offshore a pesos)') {
      ws.getCell(r, 2).numFmt = '#,##0.00';
    }
    if (s === 'Concentración Top 10 (instrumento)') {
      const c = ws.getCell(r, 2);
      if (typeof c.value === 'number') c.numFmt = '0.00%';
    }
  }
}

function buildSummarySheet(
  workbook: ExcelJS.Workbook,
  name: string,
  title: string,
  data: SummaryLine[],
  matchCol: number
): { name: string; usdCell: string; arsCell: string } {
  const ws = workbook.addWorksheet(name, { properties: { tabColor: tabArgb(COLORS.lavender) } });

  ws.mergeCells('A1:D1');
  ws.getCell('A1').value = title;
  Object.assign(ws.getCell('A1'), TITLE_STYLE);

  ws.addRow([]);
  const hRow = ws.addRow(['Categoría', 'Market Value (ARS)', 'Market Value (USD)', '% Portfolio']);
  hRow.eachCell((cell) => {
    Object.assign(cell, HEADER_STYLE);
  });

  const totalARS = data.reduce((s, d) => s + d.totalARS, 0);
  const totalUSD = data.reduce((s, d) => s + d.totalUSD, 0);
  const dataStartRow = 4;
  data.forEach((d, idx) => {
    const row = ws.addRow([d.category, null, null, null]);
    const r = row.number ?? dataStartRow + idx;
    setFormula(row.getCell(2), sumifBase(matchCol, `A${r}`, BASE_COL.ars), d.totalARS);
    setFormula(row.getCell(3), sumifBase(matchCol, `A${r}`, BASE_COL.usd), d.totalUSD);
  });
  const dataEndRow = data.length > 0 ? dataStartRow + data.length - 1 : dataStartRow;
  const totalRowNum = data.length > 0 ? dataEndRow + 1 : dataStartRow + 1;
  const totalRow = ws.addRow(['TOTAL', null, null, null]);
  totalRow.eachCell((cell) => {
    cell.font = { bold: true, name: 'Calibri' };
  });
  if (data.length > 0) {
    setFormula(totalRow.getCell(2), `SUM(B${dataStartRow}:B${dataEndRow})`, totalARS);
    setFormula(totalRow.getCell(3), `SUM(C${dataStartRow}:C${dataEndRow})`, totalUSD);
    setFormula(totalRow.getCell(4), `SUM(D${dataStartRow}:D${dataEndRow})`, 1);
    for (let r = dataStartRow; r <= dataEndRow; r++) {
      setFormula(
        ws.getCell(r, 4),
        pctOfTotalExpr('C', r, totalRowNum, 'C'),
        data[r - dataStartRow]?.weight
      );
    }
  } else {
    totalRow.getCell(2).value = 0;
    totalRow.getCell(3).value = 0;
    totalRow.getCell(4).value = 0;
  }

  ws.getColumn(1).width = 32;
  ws.getColumn(2).width = 22;
  ws.getColumn(3).width = 22;
  ws.getColumn(4).width = 14;

  for (let i = dataStartRow; i <= totalRowNum; i++) {
    ws.getCell(`B${i}`).numFmt = '#,##0.00';
    ws.getCell(`C${i}`).numFmt = '#,##0.00';
    ws.getCell(`D${i}`).numFmt = '0.0000%';
  }

  return {
    name,
    usdCell: `'${name}'!C${totalRowNum}`,
    arsCell: `'${name}'!B${totalRowNum}`,
  };
}

function buildControlCalidad(
  workbook: ExcelJS.Workbook,
  qualityControl: QcRow[],
  alerts: AlertRow[],
  duplicates: DupRow[],
  portfolioMeta: PortfolioSheetMeta,
  baseRows: number,
  totalUSD: number,
  summaries: { name: string; usdCell: string }[]
) {
  const portfolioTotalUsdRef = cellRef(portfolioMeta.totalRow, portfolioMeta.colUsd, PORTFOLIO_SHEET);
  const ws = workbook.addWorksheet('Control_Calidad', { properties: { tabColor: tabArgb(COLORS.terracotta) } });

  ws.mergeCells('A1:F1');
  ws.getCell('A1').value = 'CONTROL DE CALIDAD Y ALERTAS';
  Object.assign(ws.getCell('A1'), TITLE_STYLE);

  ws.addRow([]);
  const reconTitle = ws.addRow(['RECONCILIACIÓN (debe cerrar al centavo)']);
  reconTitle.getCell(1).font = { bold: true, size: 12, color: { argb: COLORS.violet } };
  const reconHeader = ws.addRow(['Control', 'USD', 'Diferencia vs base', 'Estado']);
  reconHeader.eachCell((c) => {
    Object.assign(c, HEADER_STYLE);
  });
  const baseEnd = Math.max(baseRows + 1, 2);
  const usdLetter = colLetter(BASE_COL.usd);
  const baseSum = `SUM('${BASE_SHEET}'!${usdLetter}2:${usdLetter}${baseEnd})`;
  const baseRow = ws.addRow(['Base_Consolidada', null, 0, 'OK']);
  setFormula(baseRow.getCell(2), baseSum, totalUSD);
  const baseRef = `B${baseRow.number}`;
  const addRecon = (label: string, usdFormula: string) => {
    const row = ws.addRow([label, null, null, null]);
    const n = row.number ?? ws.rowCount;
    setFormula(row.getCell(2), usdFormula, totalUSD);
    setFormula(row.getCell(3), `B${n}-${baseRef}`, 0);
    setFormula(row.getCell(4), `IF(ABS(C${n})<0.01,"OK","DESCUADRE")`, 'OK');
    row.getCell(2).numFmt = '#,##0.00';
    row.getCell(3).numFmt = '#,##0.00';
  };
  addRecon('Portfolio_Consolidado', portfolioTotalUsdRef);
  for (const sheet of summaries) addRecon(sheet.name, sheet.usdCell);
  baseRow.getCell(2).numFmt = '#,##0.00';
  const fechaRow = ws.addRow(['Posiciones con fecha distinta al cierre', null, '', '']);
  setFormula(
    fechaRow.getCell(2),
    `SUMPRODUCT(('${BASE_SHEET}'!E2:E${baseEnd}<>"")*('${BASE_SHEET}'!E2:E${baseEnd}<>${FECHA_CIERRE_CELL}))`
  );

  ws.addRow([]);
  const duHeader = ws.addRow(['DUPLICADOS CROSS-BROKER DETECTADOS']);
  duHeader.getCell(1).font = { bold: true, size: 12, color: { argb: COLORS.violet } };

  if (duplicates.length > 0) {
    const hRow = ws.addRow(['Clave (ticker/ISIN/desc)', 'Descripción', 'Acción sugerida']);
    hRow.eachCell((c) => {
      c.font = HEADER_STYLE.font!;
      c.fill = HEADER_STYLE.fill!;
    });
    duplicates.forEach((d) => {
      ws.addRow([d.key, d.description, 'Consolidar o validar múltiples custodios']);
    });
  } else {
    ws.addRow(['No se detectaron instrumentos en más de un broker.']);
  }

  ws.addRow([]);
  const alH = ws.addRow(['ALERTAS DE CONCENTRACIÓN']);
  alH.getCell(1).font = { bold: true, size: 12, color: { argb: COLORS.terracotta } };

  if (alerts.length > 0) {
    const hRow = ws.addRow(['Tipo', 'Detalle', 'Monto (USD) approx', '% Portfolio', 'Nivel', 'Recomendación']);
    hRow.eachCell((c) => {
      c.font = HEADER_STYLE.font!;
      c.fill = HEADER_STYLE.fill!;
    });
    alerts.forEach((a) => {
      const row = ws.addRow([a.type, a.detail, a.value, null, a.level, a.recommendation]);
      const r = row.number ?? ws.rowCount;
      setFormula(
        row.getCell(4),
        `IF(${portfolioTotalUsdRef}=0,0,C${r}/${portfolioTotalUsdRef})`,
        a.weight
      );
      row.getCell(4).numFmt = '0.00%';
      if (a.level === 'ALTA') {
        row.getCell(5).font = { bold: true, color: { argb: COLORS.alertHigh } };
      } else {
        row.getCell(5).font = { bold: true, color: { argb: COLORS.alertMed } };
      }
    });
  } else {
    ws.addRow(['Ninguna alerta bajo reglas 5% posición / 20% cliente.']);
  }

  ws.addRow([]);
  const qcH = ws.addRow(['ISSUES DE CALIDAD DE DATOS (inconsistencias)']);
  qcH.getCell(1).font = { bold: true, size: 12, color: { argb: COLORS.violet } };

  if (qualityControl.length > 0) {
    const hRow = ws.addRow(['Categoría', 'Detalle', 'Acción', 'Severidad']);
    hRow.eachCell((c) => {
      c.font = HEADER_STYLE.font!;
      c.fill = HEADER_STYLE.fill!;
    });
    qualityControl.forEach((q) => {
      ws.addRow([q.category, q.detail, q.action, q.severity]);
    });
  } else {
    ws.addRow(['No se registraron issues en el verificador de consistencia.']);
  }

  ws.getColumn(1).width = 26;
  ws.getColumn(2).width = 55;
  ws.getColumn(3).width = 20;
  ws.getColumn(4).width = 12;
  ws.getColumn(5).width = 10;
  ws.getColumn(6).width = 50;
}

function buildDiccionario(workbook: ExcelJS.Workbook, mep: number | null, ccl: number | null, fechaCierre: string) {
  const ws = workbook.addWorksheet('Diccionario', { properties: { tabColor: tabArgb(COLORS.gold) } });

  ws.mergeCells('A1:C1');
  ws.getCell('A1').value = 'DICCIONARIO DE DATOS (consolidador-tenencias)';
  Object.assign(ws.getCell('A1'), TITLE_STYLE);

  ws.addRow([]);
  const hRow = ws.addRow(['Columna / concepto', 'Descripción', 'Regla / criterio']);
  hRow.eachCell((cell) => {
    Object.assign(cell, HEADER_STYLE);
  });

  const tcLine =
    mep != null
      ? `MEP local ${mep}. CCL ${ccl ?? mep}. Fecha de cierre ${fechaCierre}. Las tres celdas de la fila 2 del portfolio son editables.`
      : 'Sin MEP: el USD local en pesos queda pendiente hasta cargar el MEP en D2.';

  const entries: [string, string, string][] = [
    [
      'Hoja Flujo_Bonos',
      'Proyección de intereses y amortizaciones posteriores a la fecha de cierre',
      'Los cupones del día de cierre o anteriores no entran. Si cambiás la fecha en B2, volvé a exportar para recortar el flujo. Fechas en formato fecha.',
    ],
    [
      'Broker',
      'Custodio / dealer',
      ALL_BROKER_CODES.map(
        (b) => `${b} = ${BROKERS[b].nombre} (${BROKERS[b].tipo === 'offshore' ? 'offshore' : 'local'})`
      ).join(' · '),
    ],
    ['Cliente / titular', 'Persona o entidad; `cliente_id` interno y titular leído del reporte', 'Agrupado vía mapeo de cuentas y alias'],
    [
      'Clase de activo',
      'Categoría operativa: equity (incluye CEDEAR), bond, fund, on, letra, cash, etc.',
      'Infiere el parser; «other» va al flujo de glosario',
    ],
    [
      'Forma',
      'directa, ADR, ETF, CEDEAR, ON, soberano, cash',
      'Obligatoria también en offshore. No queda "sin clasificar".',
    ],
    [
      'Moneda económica',
      'Exposición USD o ARS',
      'Bonos y ONs hard-dollar (BPOA8, AO27, GD35, TLCTO, YM34O, PQCSO, PLC2O, YFCJO) son USD aunque coticen en pesos.',
    ],
    [
      'Base_Consolidada USD',
      'Precio del extracto × cantidad. Si el precio o la cantidad vienen en cero, se usa el saldo y la columna Origen dice "saldo".',
      'Offshore: USD nativo; ARS = USD × CCL (F2). Local en pesos: ARS = cantidad × precio y USD = ARS / MEP (D2). Dólar cable 7000 y dólar MEP de cash: la cantidad ya es USD, sin pasar por el precio.',
    ],
    [
      'Precio mercado',
      'Otro precio que vino en el archivo, si difiere del extracto',
      'No entra en la valuación. Trae fuente y fecha.',
    ],
    [
      'Columnas ARS en el informe',
      'Suman el ARS de la base, no un tipo de cambio por bono',
      tcLine,
    ],
    [
      'Portfolio_Consolidado',
      'Una fila por clave. El cash se separa por custodio y tipo (MM USD, USD CASH, ARS, USD MEP, USD CABLE).',
      'Valuación USD y ARS son SUMIF de Base_Consolidada. Control_Calidad compara cada hoja contra esa base.',
    ],
    [
      'Fecha de GMA',
      'Sale de la columna FechaLocal del extracto',
      'Si una fila de pesos figura en 2024, esa fecha está en el archivo del broker. El control avisa cuando no coincide con el cierre.',
    ],
    [
      'Por_Sector / Por_Jurisdiccion',
      'Sector GICS del instrumento. Local u offshore va en Por_Jurisdiccion.',
      'El cash es Efectivo. La renta fija es Renta fija.',
    ],
    [
      'Fórmulas en el Excel',
      'Valuaciones ARS, pesos %, flujos de bonos y totales usan fórmulas enlazadas',
      `TC maestro: ${PORTFOLIO_SHEET}!I2 (nombre TC_USD_ARS). Al cambiar el TC se recalculan los ARS`,
    ],
    [
      'Duplicado cross-broker',
      'Mismo instrumento (ticker/ISIN/descripción) en 2+ brokers',
      'Resaltado en cian en la hoja consolidada',
    ],
  ];

  entries.forEach((e) => ws.addRow(e));

  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 45;
  ws.getColumn(3).width = 70;
}

function buildFlujoBonosSheet(
  workbook: ExcelJS.Workbook,
  positions: Position[],
  data: {
    flowRows: { ev: BondPaymentEvent; intereses: number; amortizacion: number }[];
    missingTickers: string[];
    bondTickersInBook: string[];
  },
  meta: { configured: boolean; warning: string | null },
  flowMode: BondFlowViewMode
) {
  const ws = workbook.addWorksheet('Flujo_Bonos', { properties: { tabColor: tabArgb(COLORS.cream) } });
  const span = 'A1:L1';
  ws.mergeCells(span);
  ws.getCell('A1').value = 'PROYECCIÓN DE FLUJO DE BONOS / ON / LETRAS (nominal de cartera × calendario)';
  Object.assign(ws.getCell('A1'), TITLE_STYLE);
  ws.mergeCells('A2:L2');
  ws.getCell('A2').value =
    flowMode === 'afip'
      ? 'Vista de flujos: Régimen AFIP (bonos con doble ley: no se mezclan con ley general).'
      : 'Vista de flujos: Ley general (bonos con doble ley: no se mezclan con AFIP).';
  Object.assign(ws.getCell('A2'), SUBTITLE_STYLE);

  const bondPosCount = positions.filter(
    (p) => p.clase_activo === 'bond' || p.clase_activo === 'on' || p.clase_activo === 'letra'
  ).length;

  const lines: string[] = [];
  if (meta.warning) {
    lines.push(meta.warning);
  } else if (!meta.configured) {
    lines.push('Calendario no disponible: definí BOND_PAYMENTS_URL con el export CSV del calendario de pagos.');
  }
  if (bondPosCount === 0) {
    lines.push('No hay posiciones de renta fija (bono, ON, letra) en el consolidado.');
  }
  if (data.bondTickersInBook.length > 0 && data.missingTickers.length > 0) {
    lines.push(
      `Tickers con nominal en cartera sin eventos en calendario (ticker no coincide o falta en fuente): ${data.missingTickers.join(', ')}`
    );
  }

  for (const line of lines) {
    const row = ws.addRow([line]);
    const n = row.number ?? ws.rowCount;
    ws.mergeCells(`A${n}:L${n}`);
    const cell = ws.getCell(n, 1);
    cell.font = { italic: true, size: 10, color: { argb: COLORS.violet } };
  }

  const nominalByTicker = new Map<string, number>();
  for (const p of positions.filter(
    (p) => p.clase_activo === 'bond' || p.clase_activo === 'on' || p.clase_activo === 'letra'
  )) {
    const t = normalizeBondTicker(p.ticker);
    if (!t) continue;
    const n = Number.isFinite(p.cantidad) ? p.cantidad : 0;
    nominalByTicker.set(t, (nominalByTicker.get(t) ?? 0) + n);
  }

  let headerRowNumber = 2 + lines.length;

  if (data.flowRows.length > 0) {
    const hRow = ws.addRow([
      'Activo',
      'Emisor',
      'Fecha',
      'Moneda',
      'VN agregada cartera',
      'Cupón /100',
      'Amort /100',
      'Flujo /100',
      'Residual VN %',
      'Intereses (mon.)',
      'Amortización (mon.)',
      'Total flujo fila',
    ]);
    hRow.eachCell((c) => {
      Object.assign(c, HEADER_STYLE);
    });
    headerRowNumber = hRow.number ?? 2;

    const flowDataStartRow = headerRowNumber + 1;
    let flowIdx = 0;
    for (const { ev, intereses, amortizacion } of data.flowRows) {
      const tNorm = normalizeBondTicker(ev.asset);
      const nominal = nominalByTicker.get(tNorm) ?? 0;
      const tot = intereses + amortizacion;
      const row = ws.addRow([
        ev.asset,
        ev.issuer ?? '—',
        excelDateFromUtc(ev.date),
        ev.currency,
        nominal,
        ev.couponPer100 ?? 0,
        ev.amortizationPer100 ?? 0,
        ev.flowPer100,
        ev.residualPctOfPar != null ? ev.residualPctOfPar : '—',
        null,
        null,
        null,
      ]);
      const r = row.number ?? flowDataStartRow + flowIdx;
      flowIdx += 1;
      setFormula(row.getCell(10), `E${r}*F${r}/100`, intereses);
      setFormula(row.getCell(11), `E${r}*G${r}/100`, amortizacion);
      setFormula(row.getCell(12), `J${r}+K${r}`, tot);
      row.getCell(3).numFmt = 'DD/MM/YYYY';
      const residualVal = ev.residualPctOfPar;
      for (const col of [5, 6, 7, 8, 10, 11, 12] as const) {
        row.getCell(col).numFmt = '#,##0.00';
      }
      if (residualVal != null && Number.isFinite(residualVal)) {
        row.getCell(9).numFmt = '0.00';
      }
    }

    const totals = new Map<string, number>();
    for (const { ev, intereses, amortizacion } of data.flowRows) {
      const cur = ev.currency || 'USD';
      totals.set(cur, (totals.get(cur) ?? 0) + intereses + amortizacion);
    }
    ws.addRow([]);
    const th = ws.addRow(['Totales por moneda (sólo intereses + amort.):']);
    th.getCell(1).font = { bold: true, size: 11 };
    for (const [cur, v] of [...totals.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const tr = ws.addRow([cur, v]);
      tr.getCell(2).numFmt = '#,##0.00';
    }
  } else if (bondPosCount > 0) {
    const msg =
      data.bondTickersInBook.length > 0
        ? 'Ninguna fila del calendario coincide con los tickers de renta fija de la cartera o el calendario está vacío.'
        : 'Sin nominal deducible (revisar tickers de bono/ON/letra).';
    const out = ws.addRow([msg]);
    const n = out.number ?? ws.rowCount;
    ws.mergeCells(`A${n}:L${n}`);
    out.getCell(1).font = { italic: true, size: 10, color: { argb: COLORS.violet } };
  }

  ws.getColumn(1).width = 16;
  ws.getColumn(2).width = 24;
  ws.getColumn(3).width = 12;
  for (const c of [4, 5, 6, 7, 8, 9, 10, 11, 12]) ws.getColumn(c).width = c === 4 ? 8 : 14;
  const freezeY =
    data.flowRows.length > 0
      ? headerRowNumber
      : 2 + lines.length + (bondPosCount > 0 ? 1 : 0);
  ws.views = [{ state: 'frozen', ySplit: Math.max(3, freezeY) }];
}

function buildPorClienteSheet(workbook: ExcelJS.Workbook, sums: ClienteSummary[], total: number) {
  const ws = workbook.addWorksheet('Por_Cliente', { properties: { tabColor: tabArgb(COLORS.cream) } });
  ws.mergeCells('A1:L1');
  ws.getCell('A1').value = 'AUM POR TITULAR / CLIENTE';
  Object.assign(ws.getCell('A1'), TITLE_STYLE);
  const hRow = ws.addRow([
    'Titular',
    'Tipo',
    'AUM USD',
    'MS',
    'NETX360',
    'IEB',
    'GMA',
    '% book',
    'N posiciones',
    'N brokers',
    'Brokers',
    'Brokers / AUM',
  ]);
  hRow.eachCell((c) => {
    Object.assign(c, HEADER_STYLE);
  });
  const sorted = [...sums].sort((a, b) => b.aum_usd - a.aum_usd);
  const dataStartRow = 3;
  sorted.forEach((c, idx) => {
    const row = ws.addRow([
      c.titular,
      c.tipo_titular,
      null,
      null,
      null,
      null,
      null,
      null,
      c.positions_count,
      c.brokers.length,
      [...c.brokers].sort().join(', '),
      null,
    ]);
    const r = row.number ?? dataStartRow + idx;
    const titularRef = `A${r}`;
    setFormula(row.getCell(3), sumifBase(BASE_COL.titular, titularRef, BASE_COL.usd), c.aum_usd);
    const brokerCol: [number, string, number][] = [
      [4, 'MS', c.aum_by_broker['MS'] ?? 0],
      [5, 'NETX360', c.aum_by_broker['NETX360'] ?? 0],
      [6, 'IEB', c.aum_by_broker['IEB'] ?? 0],
      [7, 'GMA', c.aum_by_broker['GMA'] ?? 0],
    ];
    for (const [col, broker, usd] of brokerCol) {
      setFormula(
        row.getCell(col),
        sumifsBase(BASE_COL.usd, [
          { col: BASE_COL.titular, ref: titularRef },
          { col: BASE_COL.broker, ref: `"${broker}"` },
        ]),
        usd
      );
    }
    setFormula(row.getCell(12), `IF(C${r}=0,0,(D${r}+E${r}+F${r}+G${r})/C${r})`, 1);
    row.getCell(8).numFmt = '0.00%';
    row.getCell(12).numFmt = '0.00%';
    for (const col of [3, 4, 5, 6, 7]) {
      row.getCell(col).numFmt = '#,##0.00';
    }
  });
  const dataEndRow = sorted.length > 0 ? dataStartRow + sorted.length - 1 : dataStartRow;
  const totalRowNum = sorted.length > 0 ? dataEndRow + 1 : dataStartRow + 1;
  if (sorted.length > 0) {
    for (let r = dataStartRow; r <= dataEndRow; r++) {
      setFormula(
        ws.getCell(r, 8),
        pctOfTotalExpr('C', r, totalRowNum, 'C'),
        total > 0 ? (sorted[r - dataStartRow]!.aum_usd / total) : 0
      );
    }
    const totalRow = ws.addRow(['TOTAL', '', null, null, null, null, null, null, '', '', '', null]);
    const tn = totalRow.number ?? totalRowNum;
    setFormula(totalRow.getCell(3), `SUM(C${dataStartRow}:C${dataEndRow})`, total);
    setFormula(totalRow.getCell(4), `SUM(D${dataStartRow}:D${dataEndRow})`);
    setFormula(totalRow.getCell(5), `SUM(E${dataStartRow}:E${dataEndRow})`);
    setFormula(totalRow.getCell(6), `SUM(F${dataStartRow}:F${dataEndRow})`);
    setFormula(totalRow.getCell(7), `SUM(G${dataStartRow}:G${dataEndRow})`);
    setFormula(totalRow.getCell(8), `SUM(H${dataStartRow}:H${dataEndRow})`, 1);
    setFormula(totalRow.getCell(12), `IF(C${tn}=0,0,(D${tn}+E${tn}+F${tn}+G${tn})/C${tn})`, 1);
    totalRow.getCell(12).numFmt = '0.00%';
    totalRow.eachCell((cell) => {
      cell.font = { bold: true, name: 'Calibri' };
    });
  }
  ws.getColumn(1).width = 32;
  ws.getColumn(2).width = 10;
  for (let c = 3; c <= 8; c++) ws.getColumn(c).width = 16;
  ws.getColumn(11).width = 32;
  ws.getColumn(12).width = 16;
  ws.views = [{ state: 'frozen', ySplit: 2 }];
}
