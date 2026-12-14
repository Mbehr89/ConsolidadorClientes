import ExcelJS from 'exceljs';
import { ADR_CATALOG, CEDEAR_CATALOG } from '@/lib/reference/adr-cedear-catalog';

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

/**
 * Excel para completar y auditar el glosario con una IA.
 * Hojas: instrucciones, glosario (confirmados + pendientes), ADRs y CEDEARs.
 */
export async function downloadGlossaryWorkbook(rows: GlossaryExportRow[]): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Consolidador';

  const intro = workbook.addWorksheet('Instrucciones');
  intro.getColumn(1).width = 110;
  const lines = [
    'Glosario de tickers — export para completar faltantes y auditar.',
    'Hoja Glosario: una fila por ticker. lista = confirmado | pendiente.',
    'Completar si faltan: nombre, clase (equity, bond, etf, cash, fund, option, on, letra, other), pais (ISO-2), es_etf (si/no), moneda_subtipo.',
    'Columna faltantes resume huecos detectados. No borrar la columna ticker ni lista.',
    'Hojas ADRs y CEDEARs: listado de referencia. Un mismo símbolo puede ser CEDEAR en BYMA y acción o ADR en un broker offshore.',
    'El listado no es el padrón oficial de BYMA ni de la SEC; sirve para contrastar.',
  ];
  lines.forEach((text, i) => {
    intro.getCell(i + 1, 1).value = text;
  });

  const glosario = workbook.addWorksheet('Glosario');
  const headers = [
    'ticker',
    'lista',
    'nombre',
    'descripcion',
    'clase',
    'pais',
    'es_etf',
    'moneda_subtipo',
    'brokers',
    'ocurrencias',
    'estado',
    'fuente',
    'referencia_adr_cedear',
    'faltantes',
  ];
  styleHeader(glosario.addRow(headers));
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
  glosario.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  glosario.views = [{ state: 'frozen', ySplit: 1 }];
  autosize(glosario, [14, 14, 36, 42, 12, 8, 10, 20, 22, 14, 14, 12, 24, 42]);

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
