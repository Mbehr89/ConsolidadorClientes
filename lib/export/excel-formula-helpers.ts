import type ExcelJS from 'exceljs';

/** Hoja y celdas de cierre (editables, fondo amarillo). */
export const PORTFOLIO_SHEET = 'Portfolio_Consolidado';
export const BASE_SHEET = 'Base_Consolidada';
/** B2 fecha de cierre, D2 MEP local, F2 CCL (offshore a pesos). */
export const FECHA_CIERRE_CELL = `'${PORTFOLIO_SHEET}'!$B$2`;
export const MEP_CELL = `'${PORTFOLIO_SHEET}'!$D$2`;
export const CCL_CELL = `'${PORTFOLIO_SHEET}'!$F$2`;
export const TC_CELL_ABS = MEP_CELL;
export const TC_REF = MEP_CELL;

export type PortfolioSheetMeta = {
  dataStartRow: number;
  dataEndRow: number;
  totalRow: number;
  /** Columna de valuación ARS en Portfolio_Consolidado (1-based). */
  colArs: number;
  /** Columna de valuación USD en Portfolio_Consolidado (1-based). */
  colUsd: number;
};

export function xlFormula(formula: string, result?: number | string): ExcelJS.CellFormulaValue {
  return result !== undefined ? { formula, result } : { formula };
}

export function setFormula(cell: ExcelJS.Cell, formula: string, result?: number | string): void {
  cell.value = xlFormula(formula, result);
}

export function colLetter(col: number): string {
  let n = col;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function cellRef(row: number, col: number, sheet?: string): string {
  const addr = `$${colLetter(col)}$${row}`;
  return sheet ? `'${sheet}'!${addr}` : addr;
}

export function cellRefRel(row: number, col: number, sheet?: string): string {
  const addr = `${colLetter(col)}${row}`;
  return sheet ? `'${sheet}'!${addr}` : addr;
}

export function pctOfTotalExpr(valueCol: string, row: number, totalRow: number, totalCol: string): string {
  const total = `$${totalCol}$${totalRow}`;
  return `IF(${total}=0,0,${valueCol}${row}/${total})`;
}

export function registerTcNamedRange(workbook: ExcelJS.Workbook): void {
  workbook.definedNames.add(MEP_CELL, 'MEP_CIERRE');
  workbook.definedNames.add(CCL_CELL, 'CCL_CIERRE');
  workbook.definedNames.add(FECHA_CIERRE_CELL, 'FECHA_CIERRE');
  workbook.definedNames.add(MEP_CELL, 'TC_USD_ARS');
}
