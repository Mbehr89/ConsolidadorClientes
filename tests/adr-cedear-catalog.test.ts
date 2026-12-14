import { describe, expect, it } from 'vitest';
import {
  ADR_CATALOG,
  CEDEAR_CATALOG,
  adrCedearLabel,
  lookupAdr,
  lookupCedear,
} from '@/lib/reference/adr-cedear-catalog';

describe('catálogo ADR / CEDEAR', () => {
  it('no repite tickers dentro de cada lista y usa país ISO-2', () => {
    const adrTickers = ADR_CATALOG.map((r) => r.ticker);
    const cedearTickers = CEDEAR_CATALOG.map((r) => r.ticker);
    expect(new Set(adrTickers).size).toBe(adrTickers.length);
    expect(new Set(cedearTickers).size).toBe(cedearTickers.length);
    for (const row of [...ADR_CATALOG, ...CEDEAR_CATALOG]) {
      expect(row.pais).toMatch(/^[A-Z]{2}$/);
      expect(row.ticker).toBe(row.ticker.toUpperCase());
    }
  });

  it('marca tickers que están en las dos listas', () => {
    expect(lookupAdr('YPF')?.ticker_local).toBe('YPFD');
    expect(lookupCedear('AAPL')?.tipo).toBe('equity');
    expect(lookupCedear('SPY')?.tipo).toBe('etf');
    expect(adrCedearLabel('MELI')).toBe('ADR · CEDEAR');
    expect(adrCedearLabel('AAPL')).toBe('CEDEAR');
    expect(adrCedearLabel('YPFD')).toBe('');
  });
});
