'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { BrokerCode, ClaseActivo } from '@/lib/schema';
import type {
  TickerMeta,
  TickerPendiente,
  TickersMetadataStore,
  TickersPendientesStore,
} from '@/lib/config-store/types';
import { AdminOnly } from '@/components/admin-only';
import { GLOSSARY_CASH_SEGMENT_OPTIONS } from '@/lib/cash-buckets';
import { GLOSSARY_AI_INSTRUCTIONS } from '@/lib/export/glossary-contract';
import { applyGlossaryImport, parseGlossaryWorkbook } from '@/lib/export/glossary-import';
import { downloadGlossaryWorkbook, type GlossaryExportRow } from '@/lib/export/glossary-workbook';
import {
  ADR_CATALOG,
  CEDEAR_CATALOG,
  adrCedearLabel,
} from '@/lib/reference/adr-cedear-catalog';
import {
  buildConversionCatalog,
  formatEquivalencia,
  type ImportedConversion,
} from '@/lib/reference/conversion-ratios';

const CLASE_LIST: ClaseActivo[] = [
  'equity',
  'bond',
  'cash',
  'fund',
  'option',
  'etf',
  'on',
  'letra',
  'other',
];

const BROKERS: BrokerCode[] = ['MS', 'NETX360', 'GMA', 'IEB'];

function buildConfirmedMeta(
  pend: TickerPendiente,
  opts: { clase: string; pais: string; esEtf: boolean; monedaSubtipo: string }
): TickerMeta {
  const pais =
    opts.pais.trim().length === 2 ? opts.pais.trim().toUpperCase() : null;
  const segment = opts.monedaSubtipo.trim();
  const moneda_subtipo = segment.length > 0 ? segment : null;
  const clase =
    moneda_subtipo && (moneda_subtipo.startsWith('money_market') || moneda_subtipo === 'ars' || moneda_subtipo === 'mep')
      ? 'cash'
      : opts.clase;
  return {
    pais,
    clase,
    es_etf: opts.esEtf,
    nombre: pend.descripcion_muestra.slice(0, 200) || pend.ticker,
    confirmado: true,
    fuente: 'admin',
    confirmado_por: 'admin',
    fecha: new Date().toISOString(),
    moneda_subtipo,
  };
}

type RowEdit = { clase: string; pais: string; esEtf: boolean; monedaSubtipo: string };
type ConfirmedRowEdit = { nombre: string; clase: string; pais: string; esEtf: boolean; monedaSubtipo: string };

function glossaryGaps(ticker: string, nombre: string, clase: string, pais: string, esEtf: boolean): string {
  const gaps: string[] = [];
  const name = nombre.trim();
  if (!name || name.toUpperCase() === ticker.toUpperCase()) gaps.push('nombre');
  if (!clase.trim() || clase === 'other') gaps.push('clase');
  if (pais.trim().length !== 2) gaps.push('pais');
  if ((clase === 'etf') !== esEtf) gaps.push('es_etf');
  return gaps.join(', ');
}

function RefBadge({ ticker }: { ticker: string }) {
  const label = adrCedearLabel(ticker);
  if (!label) return null;
  return (
    <Badge variant="outline" className="ml-2 align-middle text-[10px] font-sans font-normal">
      {label}
    </Badge>
  );
}

function hydrateEdits(meta: TickersMetadataStore, pend: TickersPendientesStore) {
  const nextEdits: Record<string, RowEdit> = {};
  for (const [k, p] of Object.entries(pend)) {
    nextEdits[k] = {
      clase: p.clase_sugerida,
      pais: p.pais_sugerido ?? '',
      esEtf: p.clase_sugerida === 'etf',
      monedaSubtipo: p.moneda_subtipo_sugerido ?? '',
    };
  }
  const nextConfirmed: Record<string, ConfirmedRowEdit> = {};
  for (const [k, m] of Object.entries(meta)) {
    if (m.confirmado) nextConfirmed[k] = toConfirmedEdit(m);
  }
  return { nextEdits, nextConfirmed };
}

function toConfirmedEdit(m: TickerMeta): ConfirmedRowEdit {
  return {
    nombre: m.nombre,
    clase: m.clase,
    pais: m.pais ?? '',
    esEtf: m.es_etf,
    monedaSubtipo: m.moneda_subtipo ?? '',
  };
}

export default function GlosarioPage() {
  const [metadata, setMetadata] = useState<TickersMetadataStore>({});
  const [pendientes, setPendientes] = useState<TickersPendientesStore>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterBroker, setFilterBroker] = useState<BrokerCode | 'all'>('all');
  const [confirmedOpen, setConfirmedOpen] = useState(true);
  const [edits, setEdits] = useState<Record<string, RowEdit>>({});
  const [confirmedEdits, setConfirmedEdits] = useState<Record<string, ConfirmedRowEdit>>({});
  const [filterEstado, setFilterEstado] = useState<'all' | 'pendiente' | 'en_revision'>('all');
  const [filterSegment, setFilterSegment] = useState<string>('all');
  const [refSearch, setRefSearch] = useState('');
  const [refKind, setRefKind] = useState<'adr' | 'cedear'>('cedear');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [importedRatios, setImportedRatios] = useState<ImportedConversion[]>([]);
  const [ratioSearch, setRatioSearch] = useState('');
  const [ratioKind, setRatioKind] = useState<'all' | 'cedear' | 'adr'>('all');
  const [ratioFill, setRatioFill] = useState<'all' | 'con' | 'sin'>('all');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const [mr, pr, cr] = await Promise.all([
        fetch('/api/config/tickers-metadata'),
        fetch('/api/config/tickers-pendientes'),
        fetch('/api/config/conversiones'),
      ]);
      if (!mr.ok || !pr.ok || !cr.ok) throw new Error('No se pudo cargar');
      const meta = (await mr.json()) as TickersMetadataStore;
      const pend = (await pr.json()) as TickersPendientesStore;
      const ratios = (await cr.json()) as ImportedConversion[];
      setMetadata(meta);
      setPendientes(pend);
      setImportedRatios(ratios);
      const hydrated = hydrateEdits(meta, pend);
      setEdits(hydrated.nextEdits);
      setConfirmedEdits(hydrated.nextConfirmed);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const persistBoth = useCallback(async (meta: TickersMetadataStore, pend: TickersPendientesStore) => {
    const [r1, r2] = await Promise.all([
      fetch('/api/config/tickers-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(meta),
      }),
      fetch('/api/config/tickers-pendientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pend),
      }),
    ]);
    if (!r1.ok || !r2.ok) throw new Error('Error al guardar');
    setMetadata(meta);
    setPendientes(pend);
    window.dispatchEvent(new CustomEvent('glosario-pending-updated'));
  }, []);

  const pendienteList = useMemo(() => Object.values(pendientes), [pendientes]);

  const filteredPendientes = useMemo(() => {
    let list = pendienteList;
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.ticker.toLowerCase().includes(q) ||
          p.descripcion_muestra.toLowerCase().includes(q)
      );
    }
    if (filterBroker !== 'all') {
      list = list.filter((p) => p.brokers_detectados.includes(filterBroker));
    }
    if (filterEstado !== 'all') {
      list = list.filter((p) => p.estado === filterEstado);
    }
    if (filterSegment !== 'all') {
      list = list.filter((p) => {
        const seg = edits[p.ticker]?.monedaSubtipo ?? p.moneda_subtipo_sugerido ?? '';
        if (filterSegment === 'mm') return seg.startsWith('money_market');
        return seg === filterSegment;
      });
    }
    return list.sort((a, b) => b.ocurrencias - a.ocurrencias);
  }, [pendienteList, search, filterBroker, filterEstado, filterSegment, edits]);

  const confirmOne = useCallback(
    async (ticker: string) => {
      const pend = pendientes[ticker];
      if (!pend) return;
      const e = edits[ticker] ?? {
        clase: pend.clase_sugerida,
        pais: pend.pais_sugerido ?? '',
        esEtf: pend.clase_sugerida === 'etf',
        monedaSubtipo: pend.moneda_subtipo_sugerido ?? '',
      };
      setSaving(true);
      setError(null);
      try {
        const built = buildConfirmedMeta(pend, {
          clase: e.clase,
          pais: e.pais,
          esEtf: e.esEtf,
          monedaSubtipo: e.monedaSubtipo,
        });
        const meta = { ...metadata, [ticker]: built };
        const rest = { ...pendientes };
        delete rest[ticker];
        await persistBoth(meta, rest);
        setConfirmedEdits((prev) => ({
          ...prev,
          [ticker]: toConfirmedEdit(built),
        }));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setSaving(false);
      }
    },
    [pendientes, metadata, edits, persistBoth]
  );

  const ignoreOne = useCallback(
    async (ticker: string) => {
      const pend = pendientes[ticker];
      if (!pend) return;
      setSaving(true);
      setError(null);
      try {
        const next = {
          ...pendientes,
          [ticker]: { ...pend, estado: 'en_revision' as const },
        };
        await persistBoth(metadata, next);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setSaving(false);
      }
    },
    [pendientes, metadata, persistBoth]
  );

  const saveConfirmed = useCallback(
    async (ticker: string) => {
      const m = metadata[ticker];
      const e = confirmedEdits[ticker];
      if (!m?.confirmado || !e) return;
      setSaving(true);
      setError(null);
      try {
        const pais = e.pais.trim().length === 2 ? e.pais.trim().toUpperCase() : null;
        const segment = e.monedaSubtipo.trim();
        const moneda_subtipo = segment.length > 0 ? segment : null;
        const clase =
          moneda_subtipo &&
          (moneda_subtipo.startsWith('money_market') || moneda_subtipo === 'ars' || moneda_subtipo === 'mep')
            ? 'cash'
            : e.clase;
        const nextMeta: TickerMeta = {
          ...m,
          nombre: e.nombre.trim().slice(0, 200) || ticker,
          clase,
          pais,
          es_etf: e.esEtf,
          moneda_subtipo,
          confirmado: true,
          fuente: 'admin',
          confirmado_por: 'admin',
          fecha: new Date().toISOString(),
        };
        await persistBoth({ ...metadata, [ticker]: nextMeta }, pendientes);
        setConfirmedEdits((prev) => ({ ...prev, [ticker]: toConfirmedEdit(nextMeta) }));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error');
      } finally {
        setSaving(false);
      }
    },
    [metadata, confirmedEdits, pendientes, persistBoth]
  );

  const confirmAllFiltered = useCallback(async () => {
    const toConfirm = filteredPendientes.filter((p) => p.estado === 'pendiente');
    if (toConfirm.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      let meta = { ...metadata };
      let pend = { ...pendientes };
      for (const p of toConfirm) {
        meta[p.ticker] = buildConfirmedMeta(p, {
          clase: p.clase_sugerida,
          pais: p.pais_sugerido ?? '',
          esEtf: p.clase_sugerida === 'etf',
          monedaSubtipo: p.moneda_subtipo_sugerido ?? '',
        });
        delete pend[p.ticker];
      }
      await persistBoth(meta, pend);
      setConfirmedEdits((prev) => {
        const next = { ...prev };
        for (const p of toConfirm) {
          const row = meta[p.ticker]!;
          next[p.ticker] = toConfirmedEdit(row);
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  }, [filteredPendientes, metadata, pendientes, persistBoth]);

  const confirmedEntries = useMemo(
    () =>
      Object.entries(metadata)
        .filter(([, m]) => m.confirmado)
        .sort((a, b) => a[0].localeCompare(b[0])),
    [metadata]
  );

  const pendingCount = useMemo(
    () => pendienteList.filter((p) => p.estado === 'pendiente').length,
    [pendienteList]
  );

  const exportRows = useMemo((): GlossaryExportRow[] => {
    const rows: GlossaryExportRow[] = [];
    for (const [ticker, m] of Object.entries(metadata)) {
      if (!m.confirmado) continue;
      const e = confirmedEdits[ticker] ?? toConfirmedEdit(m);
      rows.push({
        ticker,
        lista: 'confirmado',
        nombre: e.nombre,
        descripcion: '',
        clase: e.clase,
        pais: e.pais.trim().toUpperCase(),
        es_etf: e.esEtf ? 'si' : 'no',
        moneda_subtipo: e.monedaSubtipo,
        brokers: '',
        ocurrencias: '',
        estado: 'confirmado',
        fuente: m.fuente,
        referencia_adr_cedear: adrCedearLabel(ticker),
        faltantes: glossaryGaps(ticker, e.nombre, e.clase, e.pais, e.esEtf),
      });
    }
    for (const p of pendienteList) {
      const e = edits[p.ticker] ?? {
        clase: p.clase_sugerida,
        pais: p.pais_sugerido ?? '',
        esEtf: p.clase_sugerida === 'etf',
        monedaSubtipo: p.moneda_subtipo_sugerido ?? '',
      };
      rows.push({
        ticker: p.ticker,
        lista: 'pendiente',
        nombre: '',
        descripcion: p.descripcion_muestra,
        clase: e.clase,
        pais: e.pais.trim().toUpperCase(),
        es_etf: e.esEtf ? 'si' : 'no',
        moneda_subtipo: e.monedaSubtipo,
        brokers: p.brokers_detectados.join(', '),
        ocurrencias: p.ocurrencias,
        estado: p.estado,
        fuente: '',
        referencia_adr_cedear: adrCedearLabel(p.ticker),
        faltantes: glossaryGaps(p.ticker, '', e.clase, e.pais, e.esEtf),
      });
    }
    return rows;
  }, [metadata, pendienteList, confirmedEdits, edits]);

  const conversionCatalog = useMemo(
    () => buildConversionCatalog(importedRatios),
    [importedRatios]
  );

  const filteredConversions = useMemo(() => {
    const q = ratioSearch.trim().toLowerCase();
    return conversionCatalog.filter((row) => {
      if (ratioKind !== 'all' && row.tipo !== ratioKind) return false;
      const hasRatio = row.unidades_locales != null && row.unidades_exterior != null;
      if (ratioFill === 'con' && !hasRatio) return false;
      if (ratioFill === 'sin' && hasRatio) return false;
      if (!q) return true;
      return (
        row.ticker_local.toLowerCase().includes(q) ||
        row.ticker_exterior.toLowerCase().includes(q) ||
        row.nombre.toLowerCase().includes(q)
      );
    });
  }, [conversionCatalog, ratioSearch, ratioKind, ratioFill]);

  const exportGlossary = useCallback(async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadGlossaryWorkbook(exportRows, conversionCatalog);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo exportar');
    } finally {
      setExporting(false);
    }
  }, [exportRows, conversionCatalog]);

  const importGlossary = useCallback(
    async (file: File) => {
      setImporting(true);
      setError(null);
      setImportReport(null);
      try {
        const workbook = new ExcelJS.Workbook();
        const data = await file.arrayBuffer();
        await workbook.xlsx.load(data as Parameters<typeof workbook.xlsx.load>[0]);
        const parsed = parseGlossaryWorkbook(workbook);
        if (parsed.fatal) {
          setError(parsed.fatal);
          return;
        }
        const applied = applyGlossaryImport({
          metadata,
          pendientes,
          importedRatios,
          parsed,
          now: new Date().toISOString(),
        });
        const [r1, r2, r3] = await Promise.all([
          fetch('/api/config/tickers-metadata', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(applied.metadata),
          }),
          fetch('/api/config/tickers-pendientes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(applied.pendientes),
          }),
          fetch('/api/config/conversiones', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(applied.importedRatios),
          }),
        ]);
        if (!r1.ok || !r2.ok || !r3.ok) throw new Error('No se pudo guardar el import');
        setMetadata(applied.metadata);
        setPendientes(applied.pendientes);
        setImportedRatios(applied.importedRatios);
        const hydrated = hydrateEdits(applied.metadata, applied.pendientes);
        setEdits(hydrated.nextEdits);
        setConfirmedEdits(hydrated.nextConfirmed);
        window.dispatchEvent(new CustomEvent('glosario-pending-updated'));
        const lines = [
          `Confirmados guardados: ${applied.confirmados}.`,
          `Pendientes actualizados: ${applied.pendientesActualizados}.`,
          `Conversiones guardadas: ${applied.conversiones}.`,
          ...applied.avisos.slice(0, 12).map((aviso) => aviso),
        ];
        if (applied.avisos.length > 12) {
          lines.push(`… y ${applied.avisos.length - 12} avisos más.`);
        }
        setImportReport(lines.join('\n'));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo importar');
      } finally {
        setImporting(false);
        if (fileRef.current) fileRef.current.value = '';
      }
    },
    [metadata, pendientes, importedRatios]
  );

  const copyInstructions = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(GLOSSARY_AI_INSTRUCTIONS);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('No se pudo copiar. Seleccioná el texto de las instrucciones.');
    }
  }, []);

  const filteredAdrs = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return ADR_CATALOG;
    return ADR_CATALOG.filter(
      (r) =>
        r.ticker.toLowerCase().includes(q) ||
        r.nombre.toLowerCase().includes(q) ||
        (r.ticker_local ?? '').toLowerCase().includes(q)
    );
  }, [refSearch]);

  const filteredCedears = useMemo(() => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return CEDEAR_CATALOG;
    return CEDEAR_CATALOG.filter(
      (r) =>
        r.ticker.toLowerCase().includes(q) ||
        r.nombre.toLowerCase().includes(q) ||
        r.subyacente.toLowerCase().includes(q)
    );
  }, [refSearch]);

  return (
    <AdminOnly>
      <div className="space-y-6 max-w-6xl">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Glosario de tickers</h2>
        <p className="text-muted-foreground mt-1">
          Tickers sin metadata confirmada pasan a pendientes tras cada parseo. Exportá el Excel, pedile a la IA que lo complete con las instrucciones de abajo y volvé a importar el mismo archivo.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <Badge variant="secondary">{pendingCount} pendientes</Badge>
        <Badge variant="outline">{confirmedEntries.length} confirmados</Badge>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading || exporting}
          onClick={() => void exportGlossary()}
        >
          {exporting ? 'Exportando…' : 'Exportar glosario (Excel)'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading || importing}
          onClick={() => fileRef.current?.click()}
        >
          {importing ? 'Importando…' : 'Importar Excel de la IA'}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void importGlossary(file);
          }}
        />
      </div>
      {importReport && (
        <pre className="whitespace-pre-wrap rounded-md border bg-muted/40 px-3 py-2 text-sm">
          {importReport}
        </pre>
      )}

      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Pendientes</CardTitle>
            <CardDescription>Filtros y acciones masivas</CardDescription>
          </div>
          <Button type="button" onClick={() => void confirmAllFiltered()} disabled={saving || loading}>
            Confirmar todos (vista filtrada)
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              placeholder="Buscar ticker o descripción…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-64 rounded-md border bg-background px-3 text-sm"
            />
            <select
              value={filterBroker}
              onChange={(e) => setFilterBroker(e.target.value as BrokerCode | 'all')}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Todos los brokers</option>
              {BROKERS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              value={filterEstado}
              onChange={(e) => setFilterEstado(e.target.value as typeof filterEstado)}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Todos los estados</option>
              <option value="pendiente">Pendiente</option>
              <option value="en_revision">En revisión</option>
            </select>
            <select
              value={filterSegment}
              onChange={(e) => setFilterSegment(e.target.value)}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Todos los segmentos</option>
              <option value="mm">Money market (ARS o USD)</option>
              {GLOSSARY_CASH_SEGMENT_OPTIONS.filter((o) => o.value).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-auto max-h-[480px] border rounded-md">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card border-b">
                <tr>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Ticker</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Descripción</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Brokers</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Clase</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Segmento</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase w-20">País</th>
                  <th className="text-center p-2 text-xs font-medium text-muted-foreground uppercase">ETF</th>
                  <th className="text-right p-2 text-xs font-medium text-muted-foreground uppercase">N</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Estado</th>
                  <th className="text-right p-2 text-xs font-medium text-muted-foreground uppercase">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-muted-foreground">
                      Cargando…
                    </td>
                  </tr>
                ) : filteredPendientes.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-6 text-muted-foreground text-center">
                      No hay coincidencias.
                    </td>
                  </tr>
                ) : (
                  filteredPendientes.map((p) => {
                    const e = edits[p.ticker] ?? {
                      clase: p.clase_sugerida,
                      pais: p.pais_sugerido ?? '',
                      esEtf: p.clase_sugerida === 'etf',
                      monedaSubtipo: p.moneda_subtipo_sugerido ?? '',
                    };
                    return (
                      <tr key={p.ticker} className="border-b border-border/40">
                        <td className="p-2 font-mono font-bold align-middle">
                          {p.ticker}
                          <RefBadge ticker={p.ticker} />
                        </td>
                        <td className="p-2 text-muted-foreground max-w-[220px] truncate align-middle" title={p.descripcion_muestra}>
                          {p.descripcion_muestra}
                        </td>
                        <td className="p-2 align-middle">
                          <div className="flex flex-wrap gap-1">
                            {p.brokers_detectados.map((b) => (
                              <Badge key={b} variant="outline" className="text-[10px]">
                                {b}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="p-2 align-middle">
                          <select
                            className="h-8 w-full min-w-[100px] rounded-md border bg-background px-1 text-xs"
                            value={e.clase}
                            onChange={(ev) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.ticker]: {
                                  ...e,
                                  clase: ev.target.value,
                                  esEtf: ev.target.value === 'etf',
                                },
                              }))
                            }
                          >
                            {CLASE_LIST.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 align-middle">
                          <select
                            className="h-8 w-full min-w-[108px] rounded-md border bg-background px-1 text-xs"
                            value={e.monedaSubtipo}
                            onChange={(ev) => {
                              const monedaSubtipo = ev.target.value;
                              setEdits((prev) => ({
                                ...prev,
                                [p.ticker]: {
                                  ...e,
                                  monedaSubtipo,
                                  clase:
                                    monedaSubtipo.startsWith('money_market') ||
                                    monedaSubtipo === 'ars' ||
                                    monedaSubtipo === 'mep'
                                      ? 'cash'
                                      : e.clase,
                                },
                              }));
                            }}
                          >
                            {GLOSSARY_CASH_SEGMENT_OPTIONS.map((o) => (
                              <option key={o.value || 'none'} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 align-middle">
                          <input
                            className="h-8 w-14 rounded-md border bg-background px-1 text-xs font-mono uppercase"
                            maxLength={2}
                            value={e.pais}
                            onChange={(ev) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.ticker]: { ...e, pais: ev.target.value.toUpperCase().slice(0, 2) },
                              }))
                            }
                            placeholder="AR"
                          />
                        </td>
                        <td className="p-2 text-center align-middle">
                          <input
                            type="checkbox"
                            checked={e.esEtf}
                            onChange={(ev) =>
                              setEdits((prev) => ({
                                ...prev,
                                [p.ticker]: { ...e, esEtf: ev.target.checked },
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 text-right font-mono align-middle">{p.ocurrencias}</td>
                        <td className="p-2 align-middle">
                          <Badge variant={p.estado === 'pendiente' ? 'secondary' : 'warning'}>{p.estado}</Badge>
                        </td>
                        <td className="p-2 text-right align-middle space-x-1 whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            disabled={saving}
                            onClick={() => void confirmOne(p.ticker)}
                          >
                            Confirmar
                          </Button>
                          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void ignoreOne(p.ticker)}>
                            Ignorar
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="cursor-pointer" onClick={() => setConfirmedOpen((o) => !o)}>
          <CardTitle className="text-lg flex items-center gap-2">
            Tickers confirmados ({confirmedEntries.length})
            <span className="text-muted-foreground text-sm font-normal">{confirmedOpen ? '▼' : '▶'}</span>
          </CardTitle>
          <CardDescription>Metadata completa usada por los parsers</CardDescription>
        </CardHeader>
        {confirmedOpen && (
          <CardContent className="p-0">
            <div className="overflow-auto max-h-[480px] border-t">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted/40 border-b">
                  <tr>
                    <th className="text-left p-2 font-medium">Ticker</th>
                    <th className="text-left p-2 font-medium min-w-[180px]">Nombre</th>
                    <th className="text-left p-2 font-medium">Clase</th>
                    <th className="text-left p-2 font-medium min-w-[108px]">Segmento</th>
                    <th className="text-left p-2 font-medium w-20">País</th>
                    <th className="text-center p-2 font-medium">ETF</th>
                    <th className="text-left p-2 font-medium">Fuente</th>
                    <th className="text-left p-2 font-medium">Últ. actualización</th>
                    <th className="text-right p-2 font-medium">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {confirmedEntries.map(([t, m]) => {
                    const e = confirmedEdits[t] ?? toConfirmedEdit(m);
                    const claseInList = CLASE_LIST.includes(e.clase as ClaseActivo);
                    return (
                      <tr key={t} className="border-b border-border/30">
                        <td className="p-2 font-mono font-semibold align-middle">
                          {t}
                          <RefBadge ticker={t} />
                        </td>
                        <td className="p-2 align-middle">
                          <input
                            className="w-full min-w-[160px] max-w-[280px] h-8 rounded-md border bg-background px-2 text-xs"
                            value={e.nombre}
                            onChange={(ev) =>
                              setConfirmedEdits((prev) => ({
                                ...prev,
                                [t]: { ...e, nombre: ev.target.value },
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 align-middle">
                          <select
                            className="h-8 w-full min-w-[100px] max-w-[130px] rounded-md border bg-background px-1"
                            value={e.clase}
                            onChange={(ev) => {
                              const v = ev.target.value;
                              setConfirmedEdits((prev) => ({
                                ...prev,
                                [t]: { ...e, clase: v, esEtf: v === 'etf' },
                              }));
                            }}
                          >
                            {!claseInList && <option value={e.clase}>{e.clase} (legacy)</option>}
                            {CLASE_LIST.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 align-middle">
                          <select
                            className="h-8 w-full min-w-[108px] rounded-md border bg-background px-1 text-xs"
                            value={e.monedaSubtipo}
                            onChange={(ev) => {
                              const monedaSubtipo = ev.target.value;
                              setConfirmedEdits((prev) => ({
                                ...prev,
                                [t]: {
                                  ...e,
                                  monedaSubtipo,
                                  clase:
                                    monedaSubtipo.startsWith('money_market') ||
                                    monedaSubtipo === 'ars' ||
                                    monedaSubtipo === 'mep'
                                      ? 'cash'
                                      : e.clase,
                                },
                              }));
                            }}
                          >
                            {GLOSSARY_CASH_SEGMENT_OPTIONS.map((o) => (
                              <option key={o.value || 'none'} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 align-middle">
                          <input
                            className="h-8 w-14 rounded-md border bg-background px-1 font-mono uppercase"
                            maxLength={2}
                            value={e.pais}
                            onChange={(ev) =>
                              setConfirmedEdits((prev) => ({
                                ...prev,
                                [t]: { ...e, pais: ev.target.value.toUpperCase().slice(0, 2) },
                              }))
                            }
                            placeholder="—"
                          />
                        </td>
                        <td className="p-2 text-center align-middle">
                          <input
                            type="checkbox"
                            checked={e.esEtf}
                            onChange={(ev) =>
                              setConfirmedEdits((prev) => ({
                                ...prev,
                                [t]: { ...e, esEtf: ev.target.checked },
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 text-muted-foreground align-middle">{m.fuente}</td>
                        <td className="p-2 text-muted-foreground whitespace-nowrap align-middle">
                          {m.fecha.slice(0, 10)}
                        </td>
                        <td className="p-2 text-right align-middle">
                          <Button
                            type="button"
                            size="sm"
                            disabled={saving || loading}
                            onClick={() => void saveConfirmed(t)}
                          >
                            Guardar
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="text-lg">Instrucciones para la IA</CardTitle>
            <CardDescription>
              Copiá este texto junto con el Excel. La app importa solo si las hojas y las columnas se llaman así.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void copyInstructions()}>
            {copied ? 'Copiado' : 'Copiar instrucciones'}
          </Button>
        </CardHeader>
        <CardContent>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
            {GLOSSARY_AI_INSTRUCTIONS}
          </pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Conversiones</CardTitle>
          <CardDescription>
            Cuántos papeles locales equivalen a papeles de afuera. CEDEAR: certificados BYMA contra la acción o el ETF exterior. ADR: acciones de BYMA contra el certificado de Estados Unidos. Los ratios de referencia son de fines de 2026 y un import los reemplaza.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              placeholder="Buscar ticker…"
              value={ratioSearch}
              onChange={(e) => setRatioSearch(e.target.value)}
              className="h-9 w-64 rounded-md border bg-background px-3 text-sm"
            />
            <select
              value={ratioKind}
              onChange={(e) => setRatioKind(e.target.value as 'all' | 'cedear' | 'adr')}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">CEDEARs y ADRs ({filteredConversions.length})</option>
              <option value="cedear">Solo CEDEARs</option>
              <option value="adr">Solo ADRs</option>
            </select>
            <select
              value={ratioFill}
              onChange={(e) => setRatioFill(e.target.value as 'all' | 'con' | 'sin')}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="all">Con y sin ratio</option>
              <option value="con">Con ratio</option>
              <option value="sin">Sin ratio</option>
            </select>
          </div>
          <div className="overflow-auto max-h-[420px] border rounded-md">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card border-b">
                <tr>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Tipo</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Equivalencia</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Local</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Exterior</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Notas</th>
                  <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Fuente</th>
                </tr>
              </thead>
              <tbody>
                {filteredConversions.map((row) => (
                  <tr key={`${row.tipo}-${row.ticker_local}-${row.ticker_exterior}`} className="border-b border-border/40">
                    <td className="p-2 uppercase text-xs">{row.tipo}</td>
                    <td className="p-2">{formatEquivalencia(row)}</td>
                    <td className="p-2 font-mono">{row.ticker_local}</td>
                    <td className="p-2 font-mono">{row.ticker_exterior}</td>
                    <td className="p-2 text-xs text-muted-foreground">{row.notas || '—'}</td>
                    <td className="p-2 text-xs text-muted-foreground">
                      {row.fuente === 'sin_dato' ? 'sin ratio' : row.fuente}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">ADRs y CEDEARs</CardTitle>
          <CardDescription>
            {ADR_CATALOG.length} ADRs y {CEDEAR_CATALOG.length} CEDEARs de referencia. El mismo símbolo puede ser CEDEAR en BYMA y acción o ADR en un custodio offshore. También salen en el Excel.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              placeholder="Buscar ticker o nombre…"
              value={refSearch}
              onChange={(e) => setRefSearch(e.target.value)}
              className="h-9 w-64 rounded-md border bg-background px-3 text-sm"
            />
            <select
              value={refKind}
              onChange={(e) => setRefKind(e.target.value as 'adr' | 'cedear')}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="cedear">CEDEARs ({filteredCedears.length})</option>
              <option value="adr">ADRs ({filteredAdrs.length})</option>
            </select>
          </div>
          <div className="overflow-auto max-h-[420px] border rounded-md">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card border-b">
                {refKind === 'adr' ? (
                  <tr>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Ticker</th>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Nombre</th>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">País</th>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Ticker local BYMA</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Ticker</th>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Nombre</th>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">País</th>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Tipo</th>
                    <th className="text-left p-2 text-xs font-medium text-muted-foreground uppercase">Subyacente</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {refKind === 'adr'
                  ? filteredAdrs.map((r) => (
                      <tr key={r.ticker} className="border-b border-border/40">
                        <td className="p-2 font-mono font-medium">{r.ticker}</td>
                        <td className="p-2">{r.nombre}</td>
                        <td className="p-2 font-mono">{r.pais}</td>
                        <td className="p-2 font-mono text-muted-foreground">{r.ticker_local ?? '—'}</td>
                      </tr>
                    ))
                  : filteredCedears.map((r) => (
                      <tr key={r.ticker} className="border-b border-border/40">
                        <td className="p-2 font-mono font-medium">{r.ticker}</td>
                        <td className="p-2">{r.nombre}</td>
                        <td className="p-2 font-mono">{r.pais}</td>
                        <td className="p-2">{r.tipo}</td>
                        <td className="p-2 font-mono text-muted-foreground">{r.subyacente}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
      </div>
    </AdminOnly>
  );
}
