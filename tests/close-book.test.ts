import { afterEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { buildPortfolioWorkbookBuffer } from '@/lib/export/portfolio-exceljs';
import { inferFechaCierre, valuePositionAtClose } from '@/lib/export/close-book';
import type { ClaseActivo, FormaLegal, Position } from '@/lib/schema';

type Row = [
  broker: Position['broker'],
  titular: string,
  fecha: string,
  ticker: string,
  desc: string,
  clase: ClaseActivo,
  forma: FormaLegal | null,
  pais: string,
  moneda: Position['moneda'],
  sub: string,
  qty: number,
  px: number,
];

const FUNGI: Row[] = [
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'SPY', 'STATE STR SPDR S&P 500 ETF TR TR UNIT', 'etf', null, 'US', 'USD', '', 8, 757.79625],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'XLE', 'SELECT SECTOR SPDR TR STATE STREET ENERGY', 'etf', null, 'US', 'USD', '', 64, 62.565],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'SPCX', 'SPACE EXPL TECHNOLOGIES CORP CL A', 'equity', null, 'US', 'USD', '', 21, 142.446667],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'WQTM', 'WISDOMTREE TR QUANTUM COMPUTING FD', 'etf', null, 'US', 'USD', '', 260, 38.512731],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'IREN', 'IREN LTD REGISTERED SHS', 'equity', null, 'AU', 'USD', '', 79, 38.245696],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'MSFT', 'MICROSOFT CORP COM', 'equity', null, 'US', 'USD', '', 20, 416.2475],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'MRVL', 'MARVELL TECHNOLOGY INC COM', 'equity', null, 'US', 'USD', '', 16, 185.67],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'CASH', 'BNY MELLON US TREASURY SERV SH', 'cash', null, '', 'USD', 'money_market', 0, 0],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'NFLX', 'NETFLIX INC COM', 'equity', null, 'US', 'USD', '', 123, 81.198455],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'TSM', 'TAIWAN SEMICONDUCTOR MFG CO SPONSORED ADR', 'equity', null, 'TW', 'USD', '', 10, 392.89],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'VST', 'VISTRA CORP COM', 'equity', null, 'US', 'USD', '', 45, 133.866],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'MU', 'MICRON TECHNOLOGY INC COM', 'equity', null, 'US', 'USD', '', 3, 875.74],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'GLD', 'SPDR GOLD TR GOLD SHS', 'etf', null, 'US', 'USD', '', 33, 414.993636],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'YPF', 'YPF SOCIEDAD ANONIMA SPONSORED ADR', 'equity', null, 'AR', 'USD', '', 229, 37.275284],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'NVDA', 'NVIDIA CORP COM', 'equity', null, 'US', 'USD', '', 17, 178.062353],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'MOGMF', 'MOGOTES METALS INC COM', 'fund', null, '', 'USD', '', 8500, 0.425715],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'NU', 'NU HOLDINGS LIMITED REGISTERED SHS', 'equity', null, 'KY', 'USD', '', 736, 13.574158],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'MKSI', 'MKS INC COM', 'equity', null, 'US', 'USD', '', 15, 328.832667],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'MELI', 'MERCADOLIBRE INC COM', 'equity', null, 'UY', 'USD', '', 7, 1557.955714],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'GOOGL', 'ALPHABET INC CL A', 'equity', null, 'US', 'USD', '', 36, 339.98],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'META', 'META PLATFORMS INC CL A', 'equity', null, 'US', 'USD', '', 17, 673.076471],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'SMH', 'VANECK ETF TR SEMICONDUCTOR ETF', 'etf', null, 'US', 'USD', '', 22, 486.579545],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'GGAL', 'GRUPO FINANCIERO GALICIA S A SPONS ADR', 'equity', null, 'AR', 'USD', '', 288, 43.2075],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'PBR', 'PETROLEO BRASILEIRO SA PETROBRAS SPONSORED ADR', 'equity', null, 'BR', 'USD', '', 379, 18.493905],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'XLV', 'SELECT SECTOR SPDR TR STATE STREET HEALTH', 'etf', null, 'US', 'USD', '', 102, 146.726078],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'CASH', 'CASH', 'cash', null, '', 'USD', 'usd_cash', 0, 0],
  ['NETX360', 'WONDERGRAM', '2026-11-29', 'QQQ', 'INVESCO QQQ TR UNIT SER 1', 'etf', null, 'US', 'USD', '', 8, 681.66125],
  ['GMA', 'ADAPTO FUNGTASTIC SRL', '2026-11-30', 'CASH', 'Dolar MEP (local)', 'cash', null, '', 'ARS', 'MEP', 0.42, 1],
  ['GMA', 'ADAPTO FUNGTASTIC SRL', '2024-11-04', 'CASH', 'Pesos', 'cash', null, '', 'ARS', '', 621.79, 1],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'CASH', 'DOLARES USA ESP 7000', 'cash', null, '', 'ARS', '7000', 2283.99, 1702],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'TLCTO', 'ON TELECOM AR 8,5% V.20/01/36', 'on', 'bono_local', 'AR', 'ARS', '', 26590, 1670.2],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'YM34O', 'YPF SOCIEDAD ANON REGS 8.25% V 17/01/34', 'on', 'bono_local', 'AR', 'ARS', '', 26527, 1740],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'PLC2O', 'ON PLUSPETROL CL.2 V.27/01/30 U$S CG', 'on', 'bono_local', 'AR', 'ARS', 'mep', 10598, 1707.1],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'PQCSO', 'ON PETROQUIMICA CL.S V17/02/31 U$S CG', 'on', 'bono_local', 'AR', 'ARS', 'mep', 24000, 1623.2],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'YFCJO', 'ON YPF ENERGIA ELEREGS 7.875% V 16/10/32', 'on', 'bono_local', 'AR', 'ARS', 'cable', 2000, 1680.1],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'AO27', 'BONO TESORO NACIONAL 6% 29/10/27 USD', 'bond', 'bono_local', 'AR', 'ARS', 'mep', 18780, 1693],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'BPOA8', 'BOPREAL 4A VTO31/10/28 U$S CG', 'bond', 'bono_local', 'AR', 'ARS', 'mep', 77639, 1337.6],
  ['IEB', 'Martinez Santiago Pablo', '2026-12-14', 'GD35', 'BONOS REP. ARG. U$S STEP UP V 09/07/35', 'bond', 'bono_local', 'AR', 'ARS', '', 841, 1102.5],
  ['IEB', 'FUNGALIA BLENDS', '2026-12-14', 'AO27', 'BONO TESORO NACIONAL 6% 29/10/27 USD', 'bond', 'bono_local', 'AR', 'ARS', 'mep', 6987, 1693],
];

const MEP = 1656.9;

function fungiPositions(): Position[] {
  return FUNGI.map((row, i) => {
    const [broker, titular, fecha, ticker, desc, clase, forma, pais, moneda, sub, qty, px] = row;
    const wrongUsd =
      clase === 'cash' && sub === 'money_market'
        ? 63803.82
        : clase === 'cash' && sub === '7000'
          ? 2574
          : clase === 'cash'
            ? 0
            : moneda === 'ARS'
              ? (qty * px) / 1490
              : qty * px * 0.8;
    return {
      broker,
      cuenta: '1',
      tipo_cuenta: null,
      productor: null,
      titular,
      titular_normalizado: titular.toLowerCase(),
      tipo_titular: 'persona',
      grupo_id: 'fungi',
      cliente_id: titular.toLowerCase().replace(/\s+/g, '-'),
      fecha_reporte: fecha,
      ticker,
      isin: null,
      cusip: null,
      descripcion: desc,
      clase_activo: clase,
      forma_legal: forma,
      pais_emisor: pais || null,
      moneda,
      moneda_subtipo: sub || null,
      cantidad: qty,
      cantidad_disponible: null,
      cantidad_no_disponible: null,
      precio_mercado: px,
      valor_mercado_local: moneda === 'ARS' ? qty * px : wrongUsd,
      valor_mercado_usd: wrongUsd,
      accrued_interest_usd: null,
      pct_portfolio: null,
      fx_source: broker === 'IEB' || broker === 'GMA' ? 'manual' : 'trivial',
      warnings: [],
      source_file: 'extracto.xlsx',
      source_row: i + 2,
    };
  });
}

function num(cell: ExcelJS.Cell): number {
  const v = cell.value;
  if (v != null && typeof v === 'object' && 'formula' in v) {
    const result = (v as { result?: number | string | null }).result;
    if (result == null || result === '') return 0;
    return Number(result);
  }
  if (v != null && typeof v === 'object' && 'result' in v) return Number((v as { result: number }).result);
  return Number(v);
}

function ymd(value: ExcelJS.CellValue): string {
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value ?? '').slice(0, 10);
}

describe('cierre FUNGI 30/11/2026', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('infiere el 30/11 y descarta la fecha de carga y el FechaLocal viejo de GMA', () => {
    const positions = fungiPositions();
    expect(inferFechaCierre(positions, '2026-12-14')).toBe('2026-11-30');
    expect(inferFechaCierre(positions, '2026-12-15')).toBe('2026-11-30');
  });

  it('base, portfolio y cada resumen cierran al centavo con el precio del extracto', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          configured: true,
          events: [
            { asset: 'AO27', date: '2026-09-30T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'AO27', date: '2026-10-30T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'AO27', date: '2026-11-30T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'AO27', date: '2026-12-30T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'BPOA8', date: '2026-11-02T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'BPOA8', date: '2026-12-02T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'PLC2O', date: '2026-10-27T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'PLC2O', date: '2027-01-27T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'YFCJO', date: '2026-10-16T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
            { asset: 'YFCJO', date: '2027-04-16T00:00:00.000Z', currency: 'USD', flowPer100: 1, couponPer100: 1, amortizationPer100: 0 },
          ],
        }),
      }))
    );

    const positions = fungiPositions();
    const lines = positions.map((p) => valuePositionAtClose(p, { mep: MEP, ccl: MEP, fechaCierre: '2026-11-30' }));
    const netxTitles = lines
      .filter((l) => l.position.broker === 'NETX360' && l.clase !== 'cash')
      .reduce((s, l) => s + l.usd, 0);
    const mm = lines.find((l) => l.clave === 'MM USD · NETX360');
    expect(netxTitles).toBeCloseTo(188919.66, 1);
    expect(mm?.usd).toBeCloseTo(63803.82, 2);
    expect(mm?.origen).toBe('saldo');

    const buf = await buildPortfolioWorkbookBuffer(positions, MEP, 'normal', { fechaCierre: '2026-11-30' });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);

    const base = wb.getWorksheet('Base_Consolidada')!;
    let baseUsd = 0;
    base.eachRow((row, n) => {
      if (n === 1) return;
      baseUsd += num(row.getCell(26));
      expect(String(row.getCell(12).value)).not.toBe('');
      expect(String(row.getCell(12).value)).not.toBe('sin clasificar');
    });

    const portfolio = wb.getWorksheet('Portfolio_Consolidado')!;
    expect(ymd(portfolio.getCell('B2').value)).toBe('2026-11-30');
    expect(portfolio.getCell('D2').value).toBe(MEP);
    expect(portfolio.getCell('F2').value).toBe(MEP);
    const portfolioUsd = num(portfolio.getCell(portfolio.rowCount, 6));
    expect(portfolioUsd).toBeCloseTo(baseUsd, 2);

    const googl = lines.find((l) => l.position.ticker === 'GOOGL')!;
    expect(googl.usd).toBeCloseTo(36 * 339.98, 2);
    expect(googl.mercadoPrecio).not.toBeNull();

    let cable = 0;
    const tickers: string[] = [];
    portfolio.eachRow((row, n) => {
      if (n < 6) return;
      const ticker = String(row.getCell(1).value ?? '');
      if (ticker === 'TOTAL PORTFOLIO') return;
      tickers.push(ticker);
      if (ticker === 'USD CABLE · IEB') cable = num(row.getCell(6));
    });
    expect(cable).toBeCloseTo(2283.99, 2);
    expect(tickers).toContain('MM USD · NETX360');
    expect(tickers).toContain('USD CASH · NETX360');
    expect(tickers).toContain('ARS · GMA');
    expect(tickers).toContain('USD MEP · GMA');
    expect(tickers.some((t) => t === 'CASH')).toBe(false);

    for (const name of [
      'Por_Asset_Class',
      'Por_Asset_Type',
      'Por_Sector',
      'Por_Jurisdiccion',
      'Por_Pais',
      'Por_Moneda',
      'Por_Broker',
      'Resumen_Ejecutivo',
    ]) {
      const ws = wb.getWorksheet(name);
      expect(ws, name).toBeTruthy();
    }

    const typeSheet = wb.getWorksheet('Por_Asset_Type')!;
    const typeLabels: string[] = [];
    typeSheet.eachRow((row, n) => {
      if (n < 4) return;
      const label = String(row.getCell(1).value ?? '');
      if (!label || label === 'TOTAL') return;
      typeLabels.push(label);
      expect(label).not.toBe('sin clasificar');
    });
    expect(typeLabels).toEqual(expect.arrayContaining(['ETF', 'ADR', 'directa', 'ON', 'soberano', 'cash']));
    expect(num(typeSheet.getCell(typeSheet.rowCount, 3))).toBeCloseTo(baseUsd, 2);

    const sector = wb.getWorksheet('Por_Sector')!;
    const sectorLabels = sector.getColumn(1).values.map(String);
    expect(sectorLabels).toContain('Tecnología');
    expect(sectorLabels).toContain('Renta fija');
    expect(sectorLabels).not.toContain('local');
    expect(sectorLabels).not.toContain('offshore');
    expect(num(sector.getCell(sector.rowCount, 3))).toBeCloseTo(baseUsd, 2);

    const juris = wb.getWorksheet('Por_Jurisdiccion')!;
    const jurisLabels = juris.getColumn(1).values.map(String);
    expect(jurisLabels).toContain('Local');
    expect(jurisLabels).toContain('Offshore');
    expect(num(juris.getCell(juris.rowCount, 3))).toBeCloseTo(baseUsd, 2);

    const moneda = wb.getWorksheet('Por_Moneda')!;
    const monedaLabels = moneda.getColumn(1).values.map(String).filter((v) => v === 'USD' || v === 'ARS');
    expect(monedaLabels).toContain('USD');
    expect(monedaLabels).toContain('ARS');
    expect(num(moneda.getCell(moneda.rowCount, 3))).toBeCloseTo(baseUsd, 2);

    const broker = wb.getWorksheet('Por_Broker')!;
    expect(num(broker.getCell(broker.rowCount, 3))).toBeCloseTo(baseUsd, 2);

    const resumen = wb.getWorksheet('Resumen_Ejecutivo')!;
    let resumenUsd = 0;
    resumen.eachRow((row) => {
      if (String(row.getCell(1).value) === 'Total Portfolio (USD)') resumenUsd = num(row.getCell(2));
    });
    expect(resumenUsd).toBeCloseTo(baseUsd, 2);

    const qc = wb.getWorksheet('Control_Calidad')!;
    const states: string[] = [];
    qc.eachRow((row) => {
      const estado = row.getCell(4).value;
      const text = estado && typeof estado === 'object' && 'result' in estado ? String(estado.result) : String(estado ?? '');
      if (text === 'OK' || text === 'DESCUADRE') states.push(text);
    });
    expect(states.length).toBeGreaterThan(0);
    expect(states.every((s) => s === 'OK')).toBe(true);
    const qcText = qc.getColumn(2).values.map(String).join(' ');
    expect(qcText).toContain('FechaLocal');
    expect(qc.getColumn(1).values.map(String).join(' ')).not.toContain('Concentración cliente');

    let mog = false;
    base.eachRow((row, n) => {
      if (n === 1) return;
      if (row.getCell(7).value !== 'MOGMF') return;
      mog = true;
      expect(row.getCell(11).value).toBe('equity');
      expect(row.getCell(12).value).toBe('directa');
      expect(row.getCell(13).value).toBe('CA');
      expect(row.getCell(16).value).toBe('USD');
    });
    expect(mog).toBe(true);

    const hard = ['BPOA8', 'AO27', 'GD35', 'TLCTO', 'YM34O', 'PQCSO', 'PLC2O', 'YFCJO'];
    base.eachRow((row, n) => {
      if (n === 1) return;
      const ticker = String(row.getCell(7).value ?? '');
      if (hard.includes(ticker)) expect(row.getCell(16).value).toBe('USD');
    });

    const clientes = wb.getWorksheet('Por_Cliente')!;
    let fungalia = 0;
    let fungaliaTipo = '';
    let fungaliaBrokers = 0;
    let wondergram = false;
    clientes.eachRow((row, n) => {
      if (n < 3) return;
      const name = String(row.getCell(1).value ?? '');
      if (name === 'FUNGALIA BLENDS') {
        fungalia = num(row.getCell(3));
        fungaliaTipo = String(row.getCell(2).value);
        fungaliaBrokers = num(row.getCell(12));
      }
      if (name === 'WONDERGRAM') {
        wondergram = true;
        expect(row.getCell(2).value).toBe('juridica');
      }
      if (name !== 'TOTAL' && name) expect(num(row.getCell(12))).toBeCloseTo(1, 6);
    });
    expect(wondergram).toBe(true);
    expect(fungaliaTipo).toBe('juridica');
    expect(fungalia).toBeCloseTo((6987 * 1693) / MEP, 2);
    expect(fungaliaBrokers).toBeCloseTo(1, 6);

    const flujo = wb.getWorksheet('Flujo_Bonos')!;
    const flowDates: string[] = [];
    flujo.eachRow((row, n) => {
      if (n < 3) return;
      const asset = String(row.getCell(1).value ?? '');
      if (!asset || asset.startsWith('Tickers') || asset.startsWith('Calendario') || asset.startsWith('No hay')) return;
      const date = ymd(row.getCell(3).value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      flowDates.push(date);
      expect(row.getCell(3).numFmt).toBe('DD/MM/YYYY');
      expect(date > '2026-11-30').toBe(true);
    });
    expect(flowDates).toContain('2026-12-30');
    expect(flowDates).not.toContain('2026-11-30');
    expect(flowDates).not.toContain('2026-10-16');
  });
});
