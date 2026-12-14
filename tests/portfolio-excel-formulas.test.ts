import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildPortfolioWorkbookBuffer } from '@/lib/export/portfolio-exceljs';
import type { Position } from '@/lib/schema';

function samplePosition(overrides: Partial<Position> = {}): Position {
  return {
    broker: 'IEB',
    cuenta: '123',
    tipo_cuenta: null,
    productor: null,
    titular: 'Cliente Test',
    titular_normalizado: 'cliente test',
    tipo_titular: 'persona',
    grupo_id: null,
    cliente_id: 'c1',
    fecha_reporte: '2026-06-01',
    ticker: 'GGAL',
    isin: null,
    cusip: null,
    descripcion: 'Grupo Financiero Galicia',
    clase_activo: 'equity',
    forma_legal: 'directa',
    pais_emisor: 'AR',
    moneda: 'ARS',
    moneda_subtipo: null,
    cantidad: 100,
    cantidad_disponible: null,
    cantidad_no_disponible: null,
    precio_mercado: 5000,
    valor_mercado_local: 500000,
    valor_mercado_usd: 400,
    accrued_interest_usd: null,
    pct_portfolio: 0.5,
    fx_source: 'manual',
    warnings: [],
    source_file: 'ieb.xlsx',
    source_row: 2,
  ...overrides,
  };
}

function formulaOf(cell: ExcelJS.Cell): string | null {
  const v = cell.value;
  if (v != null && typeof v === 'object' && 'formula' in v) {
    return String((v as { formula: string }).formula);
  }
  return null;
}

describe('portfolio excel export formulas', () => {
  it('writes linked formulas for TC, valuations and weights', async () => {
    const positions = [
      samplePosition(),
      samplePosition({
        ticker: 'YPFD',
        moneda: 'USD',
        precio_mercado: 12,
        cantidad: 50,
        valor_mercado_usd: 600,
        valor_mercado_local: 0,
      }),
    ];
    const buf = await buildPortfolioWorkbookBuffer(positions, 1200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);

    const portfolio = wb.getWorksheet('Portfolio_Consolidado');
    expect(portfolio).toBeTruthy();
    expect(portfolio!.getCell('I2').value).toBe(1200);
    const headers = [5, 6, 7, 8].map((col) => String(portfolio!.getCell(5, col).value));
    expect(headers).toEqual(['Valuación (ARS)', 'Valuación (USD)', '% Tenencia', 'Brokers']);
    expect(String(portfolio!.getRow(5).values)).not.toMatch(/Cantidad|Precio/);

    const ars6 = formulaOf(portfolio!.getCell('E6'));
    expect(ars6).toContain('F6');
    expect(ars6).toContain('Portfolio_Consolidado');
    expect(ars6).toContain('I$2');
    expect(portfolio!.getCell('F6').value).toBe(600);

    const weight6 = formulaOf(portfolio!.getCell('G6'));
    expect(weight6).toMatch(/F6\/\$F\$/);

    const totalUsd = formulaOf(portfolio!.getCell('F8'));
    expect(totalUsd).toMatch(/^SUM\(F6:F7\)$/);

    const byClass = wb.getWorksheet('Por_Asset_Class');
    expect(formulaOf(byClass!.getCell('B4'))).toContain('C4');
    expect(formulaOf(byClass!.getCell('D4'))).toMatch(/C4\/\$C\$/);

    const base = wb.getWorksheet('Base_Consolidada');
    const qArs = formulaOf(base!.getCell('Q2'));
    const rArs = formulaOf(base!.getCell('R2'));
    expect(qArs).toContain('M2="ARS"');
    expect(qArs).toContain('O2*P2');
    expect(rArs).toContain('M2="USD"');
    expect(rArs).toMatch(/O2\*P2.*\/.*I\$2/);

    const qUsd = formulaOf(base!.getCell('Q3'));
    const rUsd = formulaOf(base!.getCell('R3'));
    expect(base!.getCell('M3').value).toBe('USD');
    expect(base!.getCell('O3').value).toBe(50);
    expect(base!.getCell('P3').value).toBe(12);
    expect(rUsd).toContain('O3*P3');
    expect(rUsd).toContain('P3<>0');
    expect(qUsd).toMatch(/O3\*P3.*\*.*I\$2/);

    const cashBook = await buildPortfolioWorkbookBuffer(
      [
        samplePosition({
          broker: 'MS',
          ticker: 'CASH',
          descripcion: 'USD Cash',
          clase_activo: 'cash',
          forma_legal: null,
          moneda: 'USD',
          cantidad: 0,
          precio_mercado: 0,
          valor_mercado_local: 15000,
          valor_mercado_usd: 15000,
          fx_source: 'trivial',
        }),
      ],
      1200
    );
    const cashWb = new ExcelJS.Workbook();
    await cashWb.xlsx.load(cashBook);
    const cashBase = cashWb.getWorksheet('Base_Consolidada')!;
    const cashUsd = cashBase.getCell('R2').value as { formula: string; result: number };
    expect(cashUsd.formula).toContain('15000');
    expect(cashUsd.result).toBe(15000);

    const sameTicker = await buildPortfolioWorkbookBuffer(
      [
        samplePosition({
          broker: 'IEB',
          ticker: 'AAPL',
          descripcion: 'Apple CEDEAR',
          forma_legal: 'cedear',
          moneda: 'ARS',
          cantidad: 20,
          precio_mercado: 8000,
          valor_mercado_local: 160000,
          valor_mercado_usd: 100,
        }),
        samplePosition({
          broker: 'MS',
          ticker: 'AAPL',
          descripcion: 'Apple Inc',
          forma_legal: 'directa',
          moneda: 'USD',
          cantidad: 1,
          precio_mercado: 190,
          valor_mercado_local: 190,
          valor_mercado_usd: 190,
          fx_source: 'trivial',
        }),
      ],
      1500
    );
    const mixed = new ExcelJS.Workbook();
    await mixed.xlsx.load(sameTicker);
    const sheet = mixed.getWorksheet('Portfolio_Consolidado')!;
    expect(sheet.getCell('A6').value).toBe('AAPL');
    expect(sheet.getCell('A7').value).toBe('TOTAL PORTFOLIO');
    expect(sheet.getCell('F6').value).toBe(290);
    expect(sheet.getCell('H6').value).toContain('IEB');
    expect(sheet.getCell('H6').value).toContain('MS');
    const baseMixed = mixed.getWorksheet('Base_Consolidada')!;
    expect(baseMixed.getCell('O2').value).toBe(20);
    expect(baseMixed.getCell('P2').value).toBe(8000);
    expect(baseMixed.getCell('O3').value).toBe(1);
    expect(baseMixed.getCell('P3').value).toBe(190);

    const flujo = wb.getWorksheet('Flujo_Bonos');
    if (flujo && formulaOf(flujo.getCell('J10'))) {
      expect(formulaOf(flujo.getCell('J10'))).toMatch(/E\d+\*F\d+\/100/);
      expect(formulaOf(flujo.getCell('L10'))).toMatch(/J\d+\+K\d+/);
    }
  });
});
