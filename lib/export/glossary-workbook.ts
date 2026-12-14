import ExcelJS from 'exceljs';
import {
  CONVERSION_HEADERS,
  CONVERSIONES_SHEET,
  GLOSARIO_HEADERS,
  GLOSARIO_SHEET,
  GLOSSARY_AI_INSTRUCTIONS,
} from '@/lib/export/glossary-contract';
import { ADR_CATALOG, CEDEAR_CATALOG } from '@/lib/reference/adr-cedear-catalog';
import type { ConversionRatio } from '@/lib/reference/conversion-ratios';

export interface GlossaryExportRow {
  ticker: string;
  lista: 'confirmado' | 'pendiente';
  nombre: string;
  descripcion: string;
  clase: string;
  pais: string;
  es_etf: 'si' | 'no';
  moneda_subtipo: string;
  brokers: string;
  ocurrencias: number | '';
  estado: string;
  fuente: string;
  referencia_adr_cedear: string;
  faltantes: string;
}

function localDateYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF4A2C6E' },
};

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  row.height = 22;
}

function autosize(ws: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
}

export function buildGlossaryWorkbook(
  rows: GlossaryExportRow[],
  conversions: ConversionRatio[]
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Consolidador';

  const intro = workbook.addWorksheet('Instrucciones');
  intro.getColumn(1).width = 120;
  GLOSSARY_AI_INSTRUCTIONS.split('\n').forEach((text, i) => {
    const cell = intro.getCell(i + 1, 1);
    cell.value = text;
    cell.alignment = { wrapText: true, vertical: 'top' };
    if (i === 0) cell.font = { bold: true, size: 14 };
  });

  const glosario = workbook.addWorksheet(GLOSARIO_SHEET);
  styleHeader(glosario.addRow([...GLOSARIO_HEADERS]));
  const sorted = [...rows].sort((a, b) => {
    if (a.lista !== b.lista) return a.lista === 'pendiente' ? -1 : 1;
    return a.ticker.localeCompare(b.ticker);
  });
  for (const r of sorted) {
    glosario.addRow([
      r.ticker,
      r.lista,
      r.nombre,
      r.descripcion,
      r.clase,
      r.pais,
      r.es_etf,
      r.moneda_subtipo,
      r.brokers,
      r.ocurrencias,
      r.estado,
      r.fuente,
      r.referencia_adr_cedear,
      r.faltantes,
    ]);
  }
  glosario.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: GLOSARIO_HEADERS.length },
  };
  glosario.views = [{ state: 'frozen', ySplit: 1 }];
  autosize(glosario, [14, 14, 36, 42, 12, 8, 10, 20, 22, 14, 14, 12, 24, 42]);

  const conversiones = workbook.addWorksheet(CONVERSIONES_SHEET);
  styleHeader(conversiones.addRow([...CONVERSION_HEADERS]));
  for (const row of conversions) {
    conversiones.addRow([
      row.tipo,
      row.ticker_local,
      row.ticker_exterior,
      row.nombre,
      row.pais ?? '',
      row.unidades_locales ?? '',
      row.unidades_exterior ?? '',
      row.notas,
    ]);
  }
  conversiones.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: CONVERSION_HEADERS.length },
  };
  conversiones.views = [{ state: 'frozen', ySplit: 1 }];
  autosize(conversiones, [12, 16, 18, 36, 8, 20, 20, 42]);

  const adrs = workbook.addWorksheet('ADRs');
  styleHeader(adrs.addRow(['ticker', 'nombre', 'pais', 'ticker_local_byma']));
  for (const row of ADR_CATALOG) {
    adrs.addRow([row.ticker, row.nombre, row.pais, row.ticker_local ?? '']);
  }
  adrs.views = [{ state: 'frozen', ySplit: 1 }];
  autosize(adrs, [14, 40, 8, 20]);

  const cedears = workbook.addWorksheet('CEDEARs');
  styleHeader(cedears.addRow(['ticker', 'nombre', 'pais', 'tipo', 'subyacente']));
  for (const row of CEDEAR_CATALOG) {
    cedears.addRow([row.ticker, row.nombre, row.pais, row.tipo, row.subyacente]);
  }
  cedears.views = [{ state: 'frozen', ySplit: 1 }];
  autosize(cedears, [14, 42, 8, 12, 16]);

  return workbook;
}

/** Excel para completar con una IA y volver a importar en el glosario. */
export async function downloadGlossaryWorkbook(
  rows: GlossaryExportRow[],
  conversions: ConversionRatio[]
): Promise<void> {
  const workbook = buildGlossaryWorkbook(rows, conversions);
  const buf = await workbook.xlsx.writeBuffer();
  const bytes = buf instanceof ArrayBuffer ? buf : new Uint8Array(buf).buffer;
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `glosario-tickers-${localDateYmd()}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
