import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { CONVERSION_HEADERS, GLOSARIO_HEADERS } from '@/lib/export/glossary-contract';
import { applyGlossaryImport, claseForGlossarySegment, parseGlossaryWorkbook } from '@/lib/export/glossary-import';
import { buildGlossaryWorkbook, type GlossaryExportRow } from '@/lib/export/glossary-workbook';
import type { TickerPendiente, TickersMetadataStore, TickersPendientesStore } from '@/lib/config-store/types';
import {
  buildConversionCatalog,
  formatEquivalencia,
  type ImportedConversion,
} from '@/lib/reference/conversion-ratios';

async function reload(workbook: ExcelJS.Workbook): Promise<ExcelJS.Workbook> {
  const buf = await workbook.xlsx.writeBuffer();
  const next = new ExcelJS.Workbook();
  await next.xlsx.load(buf);
  return next;
}

function pendiente(ticker: string): TickerPendiente {
  return {
    ticker,
    descripcion_muestra: 'APPLE INC',
    brokers_detectados: ['IEB'],
    clase_sugerida: 'other',
    pais_sugerido: null,
    primera_aparicion: '2026-01-01T00:00:00.000Z',
    ocurrencias: 3,
    estado: 'pendiente',
  };
}

const sampleRow: GlossaryExportRow = {
  ticker: 'ZZZ',
  lista: 'pendiente',
  nombre: '',
  descripcion: 'algo',
  clase: 'other',
  pais: '',
  es_etf: 'no',
  moneda_subtipo: '',
  brokers: 'IEB',
  ocurrencias: 1,
  estado: 'pendiente',
  fuente: '',
  referencia_adr_cedear: '',
  faltantes: 'nombre, clase, pais',
};

describe('import del glosario', () => {
  it('lee el Excel exportado y conserva el ratio de AAPL y de YPF', async () => {
    const catalog = buildConversionCatalog([]);
    const workbook = await reload(buildGlossaryWorkbook([sampleRow], catalog));
    const parsed = parseGlossaryWorkbook(workbook);
    expect(parsed.fatal).toBeNull();
    expect(parsed.glosario.map((row) => row.ticker)).toEqual(['ZZZ']);
    const aapl = parsed.conversiones.find((row) => row.tipo === 'cedear' && row.ticker_local === 'AAPL');
    const ypf = parsed.conversiones.find((row) => row.tipo === 'adr' && row.ticker_exterior === 'YPF');
    expect(aapl).toMatchObject({ unidades_locales: 20, unidades_exterior: 1, ticker_exterior: 'AAPL' });
    expect(ypf).toMatchObject({ ticker_local: 'YPFD', unidades_locales: 10, unidades_exterior: 1 });
    expect(workbook.getWorksheet('Glosario')?.getRow(1).getCell(1).text).toBe(GLOSARIO_HEADERS[0]);
    expect(workbook.getWorksheet('Conversiones')?.getRow(1).getCell(6).text).toBe(CONVERSION_HEADERS[5]);
  });

  it('acepta el ratio 20:1 y también 1:4', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Conversiones');
    sheet.addRow([...CONVERSION_HEADERS]);
    sheet.addRow(['cedear', 'AAPL', 'AAPL', 'Apple', 'US', '20:1', '', '']);
    sheet.addRow(['cedear', 'GGB', 'GGB', 'Gerdau', 'BR', '1:4', '', '']);
    sheet.addRow(['adr', 'CEPU', 'CEPU', 'Central Puerto', 'AR', '', '', '']);
    const parsed = parseGlossaryWorkbook(await reload(workbook));
    expect(parsed.fatal).toBeNull();
    expect(parsed.issues).toEqual([]);
    expect(parsed.conversiones).toEqual([
      expect.objectContaining({ ticker_local: 'AAPL', unidades_locales: 20, unidades_exterior: 1 }),
      expect.objectContaining({ ticker_local: 'GGB', unidades_locales: 1, unidades_exterior: 4 }),
    ]);
  });

  it('guarda el ticker sintético de un bono con espacios y porcentaje', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Glosario');
    sheet.addRow([...GLOSARIO_HEADERS]);
    sheet.addRow([
      'AMAZON 27 3.3%',
      'confirmado',
      'Amazon.com 2027 3.3%',
      '',
      'bond',
      'US',
      'no',
      '',
    ]);
    sheet.addRow(['NU26/10/30C15.000000000', 'confirmado', 'Opción NU call', '', 'option', 'US', 'no', '']);
    sheet.addRow(['T+0 PESOS', 'confirmado', 'Plazo pesos', '', 'cash', 'AR', 'no', 'ars']);
    sheet.addRow(['TANAHPEA', 'confirmado', 'TANAHPEA', '', 'fund', 'AR', 'no', '']);
    const parsed = parseGlossaryWorkbook(await reload(workbook));
    expect(parsed.fatal).toBeNull();
    expect(parsed.glosario.map((row) => row.ticker)).toEqual([
      'AMAZON 27 3.3%',
      'NU26/10/30C15.000000000',
      'T+0 PESOS',
    ]);
    expect(parsed.issues.map((issue) => issue.mensaje).join(' ')).toMatch(/TANAHPEA/);
    const applied = applyGlossaryImport({
      metadata: {},
      pendientes: {},
      importedRatios: [],
      parsed,
      now: '2026-12-14T00:00:00.000Z',
    });
    expect(applied.metadata['AMAZON 27 3.3%']).toMatchObject({ clase: 'bond', confirmado: true });
    expect(applied.metadata['T+0 PESOS']).toMatchObject({ clase: 'cash', moneda_subtipo: 'ars' });
    expect(claseForGlossarySegment('bond', 'mep')).toBe('bond');
    expect(claseForGlossarySegment('on', 'cable')).toBe('on');
    expect(claseForGlossarySegment('option', 'ars')).toBe('option');
    expect(claseForGlossarySegment('other', 'mep')).toBe('cash');
    expect(claseForGlossarySegment('fund', 'money_market_ars')).toBe('cash');
  });

  it('rechaza una clase inválida y no confirma un pendiente', () => {
    const metadata: TickersMetadataStore = {};
    const pendientes: TickersPendientesStore = { ZZZ: pendiente('ZZZ') };
    const parsed = {
      fatal: null,
      issues: [{ hoja: 'Glosario', fila: 4, mensaje: 'ZZTOP: clase "accion" no está permitida.' }],
      glosario: [
        {
          fila: 2,
          ticker: 'ZZZ',
          lista: 'pendiente' as const,
          nombre: 'Zeta',
          clase: 'equity',
          pais: 'US',
          es_etf: false,
          moneda_subtipo: '',
        },
      ],
      conversiones: [],
    };
    const applied = applyGlossaryImport({
      metadata,
      pendientes,
      importedRatios: [],
      parsed,
      now: '2026-12-14T00:00:00.000Z',
    });
    expect(applied.confirmados).toBe(0);
    expect(applied.pendientes.ZZZ?.clase_sugerida).toBe('equity');
    expect(applied.pendientes.ZZZ?.pais_sugerido).toBe('US');
    expect(applied.metadata.ZZZ).toBeUndefined();
    expect(applied.avisos.some((aviso) => aviso.includes('nombre no se guarda'))).toBe(true);
    expect(applied.avisos.some((aviso) => aviso.includes('accion'))).toBe(true);
  });

  it('al confirmar saca el ticker de pendientes y pisa el ratio importado', () => {
    const pendientes: TickersPendientesStore = { ZZZ: pendiente('ZZZ') };
    const applied = applyGlossaryImport({
      metadata: {},
      pendientes,
      importedRatios: [],
      parsed: {
        fatal: null,
        issues: [],
        glosario: [
          {
            fila: 2,
            ticker: 'ZZZ',
            lista: 'confirmado',
            nombre: 'Zeta Corp',
            clase: 'equity',
            pais: 'US',
            es_etf: false,
            moneda_subtipo: '',
          },
        ],
        conversiones: [
          {
            fila: 2,
            tipo: 'cedear',
            ticker_local: 'AAPL',
            ticker_exterior: 'AAPL',
            nombre: 'Apple',
            pais: 'US',
            unidades_locales: 10,
            unidades_exterior: 1,
            notas: 'ajustado',
          },
        ],
      },
      now: '2026-12-14T00:00:00.000Z',
    });
    expect(applied.confirmados).toBe(1);
    expect(applied.pendientes.ZZZ).toBeUndefined();
    expect(applied.metadata.ZZZ).toMatchObject({
      nombre: 'Zeta Corp',
      clase: 'equity',
      pais: 'US',
      confirmado: true,
      fuente: 'admin',
    });
    const aapl = buildConversionCatalog(applied.importedRatios).find(
      (row) => row.tipo === 'cedear' && row.ticker_local === 'AAPL'
    );
    expect(aapl?.fuente).toBe('importado');
    expect(aapl?.unidades_locales).toBe(10);
    expect(formatEquivalencia(aapl!)).toBe('10 CEDEARs AAPL = 1 acción o cuota afuera AAPL');
  });

  it('describe el ADR de YPF y deja sin ratio lo que no está en la referencia', () => {
    const catalog = buildConversionCatalog([]);
    const ypf = catalog.find((row) => row.tipo === 'adr' && row.ticker_exterior === 'YPF');
    const desp = catalog.find((row) => row.tipo === 'cedear' && row.ticker_local === 'DESP');
    expect(formatEquivalencia(ypf!)).toBe('10 acciones locales YPFD = 1 ADR YPF');
    expect(desp?.fuente).toBe('sin_dato');
    expect(formatEquivalencia(desp!)).toBe('Sin ratio');
    const imported: ImportedConversion = {
      tipo: 'adr',
      ticker_local: 'TECO2',
      ticker_exterior: 'TEO',
      nombre: 'Telecom Argentina',
      pais: 'AR',
      unidades_locales: 5,
      unidades_exterior: 1,
      notas: '',
      fuente: 'importado',
      fecha: '2026-12-14T00:00:00.000Z',
    };
    const teo = buildConversionCatalog([imported]).find((row) => row.ticker_exterior === 'TEO' && row.tipo === 'adr');
    expect(teo).toMatchObject({ fuente: 'importado', unidades_locales: 5, ticker_local: 'TECO2' });
  });

  it('falla si no están las hojas que lee', () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Otra');
    expect(parseGlossaryWorkbook(workbook).fatal).toMatch(/Glosario/);
  });
});
