import type ExcelJS from 'exceljs';
import type { TickerMeta, TickersMetadataStore, TickersPendientesStore } from '@/lib/config-store/types';
import {
  CONVERSION_REQUIRED_HEADERS,
  CONVERSIONES_SHEET,
  GLOSARIO_REQUIRED_HEADERS,
  GLOSARIO_SHEET,
  GLOSSARY_CLASES,
  GLOSSARY_MONEDA_SUBTIPOS,
} from '@/lib/export/glossary-contract';
import {
  conversionKey,
  type ImportedConversion,
} from '@/lib/reference/conversion-ratios';

const CLASE_SET = new Set<string>(GLOSSARY_CLASES);
const SUBTIPO_SET = new Set<string>(GLOSSARY_MONEDA_SUBTIPOS);
/** Símbolos de Conversiones: letras, números y punto (BRK.B). Sin espacios. */
const CONVERSION_TICKER_RE = /^[A-Z0-9][A-Z0-9.]{0,20}$/;
/**
 * Clave del glosario, igual que la guarda el parseo: mayúsculas y espacios adentro.
 * Cubre el ticker sintético de bonos MS (`AMAZON 27 3.3%`), opciones (`SPY26/09/18P755.000000000`)
 * y rótulos (`T+0 PESOS`, `LECAP T+0B`).
 */
const GLOSSARY_TICKER_RE = /^[A-Z0-9][A-Z0-9 .%+/()\-]{0,119}$/;

export interface ParsedGlossaryRow {
  fila: number;
  ticker: string;
  lista: 'confirmado' | 'pendiente';
  nombre: string;
  clase: string;
  pais: string;
  es_etf: boolean;
  moneda_subtipo: string;
}

export interface ParsedConversionRow {
  fila: number;
  tipo: 'cedear' | 'adr';
  ticker_local: string;
  ticker_exterior: string;
  nombre: string;
  pais: string | null;
  unidades_locales: number;
  unidades_exterior: number;
  notas: string;
}

export interface GlossaryImportIssue {
  hoja: string;
  fila: number;
  mensaje: string;
}

export interface GlossaryParseResult {
  fatal: string | null;
  glosario: ParsedGlossaryRow[];
  conversiones: ParsedConversionRow[];
  issues: GlossaryImportIssue[];
}

export interface ApplyGlossaryImportResult {
  metadata: TickersMetadataStore;
  pendientes: TickersPendientesStore;
  importedRatios: ImportedConversion[];
  confirmados: number;
  pendientesActualizados: number;
  conversiones: number;
  avisos: string[];
}

function normHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  if (value instanceof Date) return '';
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text ?? '').join('').trim();
    }
    if ('result' in value && value.result != null && typeof value.result !== 'object') {
      return cellText(value.result);
    }
    if ('text' in value && typeof value.text === 'string') return value.text.trim();
  }
  return '';
}

function sheetByName(workbook: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
  const exact = workbook.getWorksheet(name);
  if (exact) return exact;
  const wanted = normHeader(name);
  return workbook.worksheets.find((ws) => normHeader(ws.name) === wanted);
}

function headerIndex(sheet: ExcelJS.Worksheet): Map<string, number> {
  const map = new Map<string, number>();
  const header = sheet.getRow(1);
  header.eachCell({ includeEmpty: false }, (cell, col) => {
    const key = normHeader(cellText(cell.value));
    if (key && !map.has(key)) map.set(key, col);
  });
  return map;
}

function missingHeaders(index: Map<string, number>, required: readonly string[]): string[] {
  return required.filter((name) => !index.has(name));
}

function readCell(row: ExcelJS.Row, index: Map<string, number>, name: string): string {
  const col = index.get(name);
  if (!col) return '';
  return cellText(row.getCell(col).value);
}

function parseGlossaryTicker(raw: string): string | null {
  const ticker = raw.trim().toUpperCase();
  if (!ticker || !GLOSSARY_TICKER_RE.test(ticker)) return null;
  return ticker;
}

function parseConversionTicker(raw: string): string | null {
  const ticker = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!ticker || !CONVERSION_TICKER_RE.test(ticker)) return null;
  return ticker;
}

function parsePais(raw: string): string | null {
  const pais = raw.trim().toUpperCase();
  if (!pais) return null;
  return /^[A-Z]{2}$/.test(pais) ? pais : null;
}

function parsePositive(raw: string): number | 'empty' | 'invalid' {
  const text = raw.trim().replace(/\s/g, '');
  if (!text) return 'empty';
  if (text.includes(',') && text.includes('.')) return 'invalid';
  const normalized = text.includes(',') ? text.replace(',', '.') : text;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return 'invalid';
  const n = Number(normalized);
  if (!Number.isFinite(n) || n <= 0) return 'invalid';
  return n;
}

function parseUnits(localRaw: string, exteriorRaw: string): { local: number; exterior: number } | 'empty' | 'invalid' {
  const localText = localRaw.trim();
  const exteriorText = exteriorRaw.trim();
  const ratio = localText.match(/^(\d+(?:[.,]\d+)?)\s*:\s*(\d+(?:[.,]\d+)?)$/);
  if (ratio && !exteriorText) {
    const local = parsePositive(ratio[1] ?? '');
    const exterior = parsePositive(ratio[2] ?? '');
    if (local === 'invalid' || local === 'empty' || exterior === 'invalid' || exterior === 'empty') {
      return 'invalid';
    }
    return { local, exterior };
  }
  const local = parsePositive(localText);
  const exterior = parsePositive(exteriorText);
  if (local === 'empty' && exterior === 'empty') return 'empty';
  if (local === 'empty' || exterior === 'empty' || local === 'invalid' || exterior === 'invalid') {
    return 'invalid';
  }
  return { local, exterior };
}

function parseEsEtf(raw: string): boolean | 'invalid' {
  const value = normHeader(raw);
  if (value === 'si' || value === 'yes' || value === 'true' || value === '1') return true;
  if (value === '' || value === 'no' || value === 'false' || value === '0') return false;
  return 'invalid';
}

function parseGlosario(sheet: ExcelJS.Worksheet, issues: GlossaryImportIssue[]): ParsedGlossaryRow[] | string {
  const index = headerIndex(sheet);
  const missing = missingHeaders(index, GLOSARIO_REQUIRED_HEADERS);
  if (missing.length > 0) {
    return `La hoja ${GLOSARIO_SHEET} no tiene las columnas: ${missing.join(', ')}.`;
  }
  const rows: ParsedGlossaryRow[] = [];
  const seen = new Set<string>();
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const tickerRaw = readCell(row, index, 'ticker');
    const listaRaw = readCell(row, index, 'lista');
    const nombre = readCell(row, index, 'nombre');
    const clase = normHeader(readCell(row, index, 'clase'));
    const paisRaw = readCell(row, index, 'pais');
    const esEtfRaw = readCell(row, index, 'es_etf');
    const subtipo = normHeader(readCell(row, index, 'moneda_subtipo'));
    if (!tickerRaw && !listaRaw && !nombre && !clase && !paisRaw && !esEtfRaw && !subtipo) return;

    const ticker = parseGlossaryTicker(tickerRaw);
    if (!ticker) {
      issues.push({ hoja: GLOSARIO_SHEET, fila: rowNumber, mensaje: `Ticker inválido: "${tickerRaw}".` });
      return;
    }
    const lista = normHeader(listaRaw);
    if (lista !== 'confirmado' && lista !== 'pendiente') {
      issues.push({
        hoja: GLOSARIO_SHEET,
        fila: rowNumber,
        mensaje: `${ticker}: lista tiene que ser confirmado o pendiente.`,
      });
      return;
    }
    if (clase && !CLASE_SET.has(clase)) {
      issues.push({
        hoja: GLOSARIO_SHEET,
        fila: rowNumber,
        mensaje: `${ticker}: clase "${clase}" no está permitida.`,
      });
      return;
    }
    const paisParsed = parsePais(paisRaw);
    if (paisRaw.trim() && !paisParsed) {
      issues.push({
        hoja: GLOSARIO_SHEET,
        fila: rowNumber,
        mensaje: `${ticker}: pais tiene que ser ISO-2.`,
      });
      return;
    }
    const esEtf = parseEsEtf(esEtfRaw);
    if (esEtf === 'invalid') {
      issues.push({
        hoja: GLOSARIO_SHEET,
        fila: rowNumber,
        mensaje: `${ticker}: es_etf tiene que ser si o no.`,
      });
      return;
    }
    if (subtipo && !SUBTIPO_SET.has(subtipo)) {
      issues.push({
        hoja: GLOSARIO_SHEET,
        fila: rowNumber,
        mensaje: `${ticker}: moneda_subtipo "${subtipo}" no está permitida.`,
      });
      return;
    }
    if (lista === 'confirmado') {
      if (!nombre.trim() || nombre.trim().toUpperCase() === ticker) {
        issues.push({
          hoja: GLOSARIO_SHEET,
          fila: rowNumber,
          mensaje: `${ticker}: un confirmado necesita nombre distinto del ticker.`,
        });
        return;
      }
      if (!clase || clase === 'other') {
        issues.push({
          hoja: GLOSARIO_SHEET,
          fila: rowNumber,
          mensaje: `${ticker}: un confirmado necesita clase distinta de other.`,
        });
        return;
      }
      if (!paisParsed) {
        issues.push({
          hoja: GLOSARIO_SHEET,
          fila: rowNumber,
          mensaje: `${ticker}: un confirmado necesita pais ISO-2.`,
        });
        return;
      }
      if ((clase === 'etf') !== esEtf) {
        issues.push({
          hoja: GLOSARIO_SHEET,
          fila: rowNumber,
          mensaje: `${ticker}: es_etf tiene que ser si solo cuando clase es etf.`,
        });
        return;
      }
    }
    if (seen.has(ticker)) {
      issues.push({
        hoja: GLOSARIO_SHEET,
        fila: rowNumber,
        mensaje: `${ticker}: ticker repetido, queda la última fila válida.`,
      });
    }
    seen.add(ticker);
    rows.push({
      fila: rowNumber,
      ticker,
      lista,
      nombre: nombre.trim().slice(0, 200),
      clase,
      pais: paisParsed ?? '',
      es_etf: esEtf,
      moneda_subtipo: subtipo,
    });
  });
  return rows;
}

function parseConversiones(sheet: ExcelJS.Worksheet, issues: GlossaryImportIssue[]): ParsedConversionRow[] | string {
  const index = headerIndex(sheet);
  const missing = missingHeaders(index, CONVERSION_REQUIRED_HEADERS);
  if (missing.length > 0) {
    return `La hoja ${CONVERSIONES_SHEET} no tiene las columnas: ${missing.join(', ')}.`;
  }
  const rows: ParsedConversionRow[] = [];
  const seen = new Set<string>();
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const tipo = normHeader(readCell(row, index, 'tipo'));
    const localRaw = readCell(row, index, 'ticker_local');
    const exteriorRaw = readCell(row, index, 'ticker_exterior');
    const nombre = readCell(row, index, 'nombre');
    const paisRaw = readCell(row, index, 'pais');
    const localUnits = readCell(row, index, 'unidades_locales');
    const exteriorUnits = readCell(row, index, 'unidades_exterior');
    const notas = readCell(row, index, 'notas');
    if (!tipo && !localRaw && !exteriorRaw && !localUnits && !exteriorUnits) return;

    if (tipo !== 'cedear' && tipo !== 'adr') {
      issues.push({
        hoja: CONVERSIONES_SHEET,
        fila: rowNumber,
        mensaje: `tipo tiene que ser cedear o adr (vino "${tipo}").`,
      });
      return;
    }
    const tickerLocal = parseConversionTicker(localRaw);
    const tickerExterior = parseConversionTicker(exteriorRaw);
    if (!tickerLocal || !tickerExterior) {
      issues.push({
        hoja: CONVERSIONES_SHEET,
        fila: rowNumber,
        mensaje: 'ticker_local y ticker_exterior son obligatorios y van en mayúsculas, sin espacios.',
      });
      return;
    }
    const paisParsed = parsePais(paisRaw);
    if (paisRaw.trim() && !paisParsed) {
      issues.push({
        hoja: CONVERSIONES_SHEET,
        fila: rowNumber,
        mensaje: `${tickerLocal}: pais tiene que ser ISO-2 o vacío.`,
      });
      return;
    }
    const units = parseUnits(localUnits, exteriorUnits);
    if (units === 'empty') return;
    if (units === 'invalid') {
      issues.push({
        hoja: CONVERSIONES_SHEET,
        fila: rowNumber,
        mensaje: `${tickerLocal}: unidades_locales y unidades_exterior tienen que ser números mayores que 0, o un ratio N:M en unidades_locales.`,
      });
      return;
    }
    const key = conversionKey({ tipo, ticker_local: tickerLocal, ticker_exterior: tickerExterior });
    if (seen.has(key)) {
      issues.push({
        hoja: CONVERSIONES_SHEET,
        fila: rowNumber,
        mensaje: `${tipo} ${tickerLocal}/${tickerExterior}: fila repetida, queda la última.`,
      });
    }
    seen.add(key);
    rows.push({
      fila: rowNumber,
      tipo,
      ticker_local: tickerLocal,
      ticker_exterior: tickerExterior,
      nombre: nombre.trim().slice(0, 200),
      pais: paisParsed,
      unidades_locales: units.local,
      unidades_exterior: units.exterior,
      notas: notas.trim().slice(0, 300),
    });
  });
  return rows;
}

export function parseGlossaryWorkbook(workbook: ExcelJS.Workbook): GlossaryParseResult {
  const glosarioSheet = sheetByName(workbook, GLOSARIO_SHEET);
  const conversionSheet = sheetByName(workbook, CONVERSIONES_SHEET);
  if (!glosarioSheet && !conversionSheet) {
    return {
      fatal: `El archivo no tiene la hoja ${GLOSARIO_SHEET} ni la hoja ${CONVERSIONES_SHEET}.`,
      glosario: [],
      conversiones: [],
      issues: [],
    };
  }
  const issues: GlossaryImportIssue[] = [];
  let glosario: ParsedGlossaryRow[] = [];
  let conversiones: ParsedConversionRow[] = [];
  if (glosarioSheet) {
    const parsed = parseGlosario(glosarioSheet, issues);
    if (typeof parsed === 'string') {
      return { fatal: parsed, glosario: [], conversiones: [], issues };
    }
    glosario = parsed;
  }
  if (conversionSheet) {
    const parsed = parseConversiones(conversionSheet, issues);
    if (typeof parsed === 'string') {
      return { fatal: parsed, glosario: [], conversiones: [], issues };
    }
    conversiones = parsed;
  }
  return { fatal: null, glosario, conversiones, issues };
}

/**
 * Money market siempre es cash. ars/mep/cable solo fuerzan cash si la clase
 * no es un instrumento (vacío, other o cash). Un bono en MEP sigue siendo bond.
 */
export function claseForGlossarySegment(clase: string, monedaSubtipo: string): string {
  const sub = monedaSubtipo.trim().toLowerCase();
  if (sub.startsWith('money_market')) return 'cash';
  if (
    (sub === 'ars' || sub === 'mep' || sub === 'cable' || sub === 'especie_7000' || sub === 'especie_10000') &&
    (clase === '' || clase === 'other' || clase === 'cash')
  ) {
    return 'cash';
  }
  return clase;
}

export function applyGlossaryImport(input: {
  metadata: TickersMetadataStore;
  pendientes: TickersPendientesStore;
  importedRatios: ImportedConversion[];
  parsed: GlossaryParseResult;
  now: string;
}): ApplyGlossaryImportResult {
  const metadata: TickersMetadataStore = { ...input.metadata };
  const pendientes: TickersPendientesStore = { ...input.pendientes };
  const avisos = input.parsed.issues.map((issue) => `${issue.hoja} fila ${issue.fila}: ${issue.mensaje}`);
  let confirmados = 0;
  let pendientesActualizados = 0;

  const glosarioByTicker = new Map<string, ParsedGlossaryRow>();
  for (const row of input.parsed.glosario) glosarioByTicker.set(row.ticker, row);

  for (const row of glosarioByTicker.values()) {
    if (row.lista === 'pendiente') {
      const current = pendientes[row.ticker];
      if (!current) {
        if (metadata[row.ticker]?.confirmado) {
          avisos.push(`${row.ticker} sigue confirmado: lista=pendiente no lo baja.`);
        } else {
          avisos.push(`${row.ticker} no está en pendientes. Para darlo de alta, lista tiene que ser confirmado.`);
        }
        continue;
      }
      if (row.nombre.trim()) {
        avisos.push(`${row.ticker}: el nombre no se guarda mientras lista sea pendiente.`);
      }
      pendientes[row.ticker] = {
        ...current,
        clase_sugerida: row.clase || current.clase_sugerida,
        pais_sugerido: row.pais.length === 2 ? row.pais : current.pais_sugerido,
        moneda_subtipo_sugerido: row.moneda_subtipo || current.moneda_subtipo_sugerido || null,
      };
      pendientesActualizados += 1;
      continue;
    }

    const moneda = row.moneda_subtipo || null;
    const next: TickerMeta = {
      pais: row.pais,
      clase: claseForGlossarySegment(row.clase, row.moneda_subtipo),
      es_etf: row.es_etf,
      nombre: row.nombre,
      confirmado: true,
      fuente: 'admin',
      confirmado_por: 'import',
      fecha: input.now,
      moneda_subtipo: moneda,
    };
    metadata[row.ticker] = next;
    if (pendientes[row.ticker]) delete pendientes[row.ticker];
    confirmados += 1;
  }

  const ratios = new Map(input.importedRatios.map((row) => [conversionKey(row), row]));
  let conversiones = 0;
  const conversionByKey = new Map<string, ParsedConversionRow>();
  for (const row of input.parsed.conversiones) {
    conversionByKey.set(conversionKey(row), row);
  }
  for (const row of conversionByKey.values()) {
    ratios.set(conversionKey(row), {
      tipo: row.tipo,
      ticker_local: row.ticker_local,
      ticker_exterior: row.ticker_exterior,
      nombre: row.nombre,
      pais: row.pais,
      unidades_locales: row.unidades_locales,
      unidades_exterior: row.unidades_exterior,
      notas: row.notas,
      fuente: 'importado',
      fecha: input.now,
    });
    conversiones += 1;
  }

  return {
    metadata,
    pendientes,
    importedRatios: [...ratios.values()],
    confirmados,
    pendientesActualizados,
    conversiones,
    avisos,
  };
}
