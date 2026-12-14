/**
 * Referencia de ADRs (listados en EE.UU.) y CEDEARs (BYMA).
 * No es el padrón oficial: sirve para auditar el glosario.
 * Un mismo ticker puede ser CEDEAR en el mercado local y acción/ADR en el offshore.
 */

export interface AdrRef {
  ticker: string;
  nombre: string;
  pais: string;
  /** Acción ordinaria en BYMA, cuando el símbolo local es distinto o el mismo. */
  ticker_local: string | null;
}

export interface CedearRef {
  ticker: string;
  nombre: string;
  pais: string;
  tipo: 'equity' | 'etf';
  /** Símbolo del subyacente en su mercado (suele coincidir con el CEDEAR). */
  subyacente: string;
}

export const ADR_CATALOG: readonly AdrRef[] = [
  { ticker: 'BBAR', nombre: 'BBVA Argentina', pais: 'AR', ticker_local: 'BBAR' },
  { ticker: 'BIOX', nombre: 'Bioceres Crop Solutions', pais: 'AR', ticker_local: null },
  { ticker: 'BMA', nombre: 'Banco Macro', pais: 'AR', ticker_local: 'BMA' },
  { ticker: 'CEPU', nombre: 'Central Puerto', pais: 'AR', ticker_local: 'CEPU' },
  { ticker: 'CRESY', nombre: 'Cresud', pais: 'AR', ticker_local: 'CRES' },
  { ticker: 'DESP', nombre: 'Despegar.com', pais: 'AR', ticker_local: null },
  { ticker: 'EDN', nombre: 'Edenor', pais: 'AR', ticker_local: 'EDN' },
  { ticker: 'GGAL', nombre: 'Grupo Financiero Galicia', pais: 'AR', ticker_local: 'GGAL' },
  { ticker: 'IRS', nombre: 'IRSA', pais: 'AR', ticker_local: 'IRSA' },
  { ticker: 'LOMA', nombre: 'Loma Negra', pais: 'AR', ticker_local: 'LOMA' },
  { ticker: 'PAM', nombre: 'Pampa Energía', pais: 'AR', ticker_local: 'PAMP' },
  { ticker: 'SUPV', nombre: 'Grupo Supervielle', pais: 'AR', ticker_local: 'SUPV' },
  { ticker: 'TEO', nombre: 'Telecom Argentina', pais: 'AR', ticker_local: 'TECO2' },
  { ticker: 'TGS', nombre: 'Transportadora de Gas del Sur', pais: 'AR', ticker_local: 'TGSU2' },
  { ticker: 'TX', nombre: 'Ternium', pais: 'AR', ticker_local: 'TXAR' },
  { ticker: 'YPF', nombre: 'YPF', pais: 'AR', ticker_local: 'YPFD' },
  { ticker: 'VIST', nombre: 'Vista Energy', pais: 'MX', ticker_local: 'VIST' },
  { ticker: 'GLOB', nombre: 'Globant', pais: 'LU', ticker_local: null },
  { ticker: 'MELI', nombre: 'Mercado Libre', pais: 'UY', ticker_local: null },
  { ticker: 'ABEV', nombre: 'Ambev', pais: 'BR', ticker_local: null },
  { ticker: 'BBD', nombre: 'Banco Bradesco', pais: 'BR', ticker_local: null },
  { ticker: 'BSBR', nombre: 'Banco Santander Brasil', pais: 'BR', ticker_local: null },
  { ticker: 'ERJ', nombre: 'Embraer', pais: 'BR', ticker_local: null },
  { ticker: 'GGB', nombre: 'Gerdau', pais: 'BR', ticker_local: null },
  { ticker: 'ITUB', nombre: 'Itaú Unibanco', pais: 'BR', ticker_local: null },
  { ticker: 'PBR', nombre: 'Petrobras', pais: 'BR', ticker_local: null },
  { ticker: 'SID', nombre: 'CSN', pais: 'BR', ticker_local: null },
  { ticker: 'UGP', nombre: 'Ultrapar', pais: 'BR', ticker_local: null },
  { ticker: 'VALE', nombre: 'Vale', pais: 'BR', ticker_local: null },
  { ticker: 'AMX', nombre: 'América Móvil', pais: 'MX', ticker_local: null },
  { ticker: 'CX', nombre: 'Cemex', pais: 'MX', ticker_local: null },
  { ticker: 'FMX', nombre: 'FEMSA', pais: 'MX', ticker_local: null },
  { ticker: 'SQM', nombre: 'Sociedad Química y Minera', pais: 'CL', ticker_local: null },
  { ticker: 'BCH', nombre: 'Banco de Chile', pais: 'CL', ticker_local: null },
  { ticker: 'EC', nombre: 'Ecopetrol', pais: 'CO', ticker_local: null },
  { ticker: 'CIB', nombre: 'Bancolombia', pais: 'CO', ticker_local: null },
  { ticker: 'AVAL', nombre: 'Grupo Aval', pais: 'CO', ticker_local: null },
] as const;

export const CEDEAR_CATALOG: readonly CedearRef[] = [
  { ticker: 'AAPL', nombre: 'Apple', pais: 'US', tipo: 'equity', subyacente: 'AAPL' },
  { ticker: 'ABBV', nombre: 'AbbVie', pais: 'US', tipo: 'equity', subyacente: 'ABBV' },
  { ticker: 'ABNB', nombre: 'Airbnb', pais: 'US', tipo: 'equity', subyacente: 'ABNB' },
  { ticker: 'ABT', nombre: 'Abbott', pais: 'US', tipo: 'equity', subyacente: 'ABT' },
  { ticker: 'ADBE', nombre: 'Adobe', pais: 'US', tipo: 'equity', subyacente: 'ADBE' },
  { ticker: 'AMD', nombre: 'AMD', pais: 'US', tipo: 'equity', subyacente: 'AMD' },
  { ticker: 'AMGN', nombre: 'Amgen', pais: 'US', tipo: 'equity', subyacente: 'AMGN' },
  { ticker: 'AMZN', nombre: 'Amazon', pais: 'US', tipo: 'equity', subyacente: 'AMZN' },
  { ticker: 'ASML', nombre: 'ASML', pais: 'NL', tipo: 'equity', subyacente: 'ASML' },
  { ticker: 'AVGO', nombre: 'Broadcom', pais: 'US', tipo: 'equity', subyacente: 'AVGO' },
  { ticker: 'BA', nombre: 'Boeing', pais: 'US', tipo: 'equity', subyacente: 'BA' },
  { ticker: 'BABA', nombre: 'Alibaba', pais: 'CN', tipo: 'equity', subyacente: 'BABA' },
  { ticker: 'BAC', nombre: 'Bank of America', pais: 'US', tipo: 'equity', subyacente: 'BAC' },
  { ticker: 'BIDU', nombre: 'Baidu', pais: 'CN', tipo: 'equity', subyacente: 'BIDU' },
  { ticker: 'BRKB', nombre: 'Berkshire Hathaway', pais: 'US', tipo: 'equity', subyacente: 'BRK.B' },
  { ticker: 'C', nombre: 'Citigroup', pais: 'US', tipo: 'equity', subyacente: 'C' },
  { ticker: 'CAT', nombre: 'Caterpillar', pais: 'US', tipo: 'equity', subyacente: 'CAT' },
  { ticker: 'COIN', nombre: 'Coinbase', pais: 'US', tipo: 'equity', subyacente: 'COIN' },
  { ticker: 'COST', nombre: 'Costco', pais: 'US', tipo: 'equity', subyacente: 'COST' },
  { ticker: 'CRM', nombre: 'Salesforce', pais: 'US', tipo: 'equity', subyacente: 'CRM' },
  { ticker: 'CRWD', nombre: 'CrowdStrike', pais: 'US', tipo: 'equity', subyacente: 'CRWD' },
  { ticker: 'CSCO', nombre: 'Cisco', pais: 'US', tipo: 'equity', subyacente: 'CSCO' },
  { ticker: 'CVX', nombre: 'Chevron', pais: 'US', tipo: 'equity', subyacente: 'CVX' },
  { ticker: 'DE', nombre: 'Deere', pais: 'US', tipo: 'equity', subyacente: 'DE' },
  { ticker: 'DESP', nombre: 'Despegar.com', pais: 'AR', tipo: 'equity', subyacente: 'DESP' },
  { ticker: 'DIS', nombre: 'Walt Disney', pais: 'US', tipo: 'equity', subyacente: 'DIS' },
  { ticker: 'GE', nombre: 'GE Aerospace', pais: 'US', tipo: 'equity', subyacente: 'GE' },
  { ticker: 'GILD', nombre: 'Gilead', pais: 'US', tipo: 'equity', subyacente: 'GILD' },
  { ticker: 'GLOB', nombre: 'Globant', pais: 'LU', tipo: 'equity', subyacente: 'GLOB' },
  { ticker: 'GOLD', nombre: 'Barrick Gold', pais: 'CA', tipo: 'equity', subyacente: 'GOLD' },
  { ticker: 'GOOGL', nombre: 'Alphabet', pais: 'US', tipo: 'equity', subyacente: 'GOOGL' },
  { ticker: 'GS', nombre: 'Goldman Sachs', pais: 'US', tipo: 'equity', subyacente: 'GS' },
  { ticker: 'HD', nombre: 'Home Depot', pais: 'US', tipo: 'equity', subyacente: 'HD' },
  { ticker: 'IBM', nombre: 'IBM', pais: 'US', tipo: 'equity', subyacente: 'IBM' },
  { ticker: 'INTC', nombre: 'Intel', pais: 'US', tipo: 'equity', subyacente: 'INTC' },
  { ticker: 'JNJ', nombre: 'Johnson & Johnson', pais: 'US', tipo: 'equity', subyacente: 'JNJ' },
  { ticker: 'JPM', nombre: 'JPMorgan Chase', pais: 'US', tipo: 'equity', subyacente: 'JPM' },
  { ticker: 'KO', nombre: 'Coca-Cola', pais: 'US', tipo: 'equity', subyacente: 'KO' },
  { ticker: 'LLY', nombre: 'Eli Lilly', pais: 'US', tipo: 'equity', subyacente: 'LLY' },
  { ticker: 'MA', nombre: 'Mastercard', pais: 'US', tipo: 'equity', subyacente: 'MA' },
  { ticker: 'MCD', nombre: "McDonald's", pais: 'US', tipo: 'equity', subyacente: 'MCD' },
  { ticker: 'MELI', nombre: 'Mercado Libre', pais: 'UY', tipo: 'equity', subyacente: 'MELI' },
  { ticker: 'META', nombre: 'Meta Platforms', pais: 'US', tipo: 'equity', subyacente: 'META' },
  { ticker: 'MMM', nombre: '3M', pais: 'US', tipo: 'equity', subyacente: 'MMM' },
  { ticker: 'MRK', nombre: 'Merck', pais: 'US', tipo: 'equity', subyacente: 'MRK' },
  { ticker: 'MSFT', nombre: 'Microsoft', pais: 'US', tipo: 'equity', subyacente: 'MSFT' },
  { ticker: 'NEM', nombre: 'Newmont', pais: 'US', tipo: 'equity', subyacente: 'NEM' },
  { ticker: 'NFLX', nombre: 'Netflix', pais: 'US', tipo: 'equity', subyacente: 'NFLX' },
  { ticker: 'NIO', nombre: 'NIO', pais: 'CN', tipo: 'equity', subyacente: 'NIO' },
  { ticker: 'NKE', nombre: 'Nike', pais: 'US', tipo: 'equity', subyacente: 'NKE' },
  { ticker: 'NU', nombre: 'Nu Holdings', pais: 'KY', tipo: 'equity', subyacente: 'NU' },
  { ticker: 'NVDA', nombre: 'NVIDIA', pais: 'US', tipo: 'equity', subyacente: 'NVDA' },
  { ticker: 'ORCL', nombre: 'Oracle', pais: 'US', tipo: 'equity', subyacente: 'ORCL' },
  { ticker: 'PBR', nombre: 'Petrobras', pais: 'BR', tipo: 'equity', subyacente: 'PBR' },
  { ticker: 'PEP', nombre: 'PepsiCo', pais: 'US', tipo: 'equity', subyacente: 'PEP' },
  { ticker: 'PFE', nombre: 'Pfizer', pais: 'US', tipo: 'equity', subyacente: 'PFE' },
  { ticker: 'PG', nombre: 'Procter & Gamble', pais: 'US', tipo: 'equity', subyacente: 'PG' },
  { ticker: 'PLTR', nombre: 'Palantir', pais: 'US', tipo: 'equity', subyacente: 'PLTR' },
  { ticker: 'PYPL', nombre: 'PayPal', pais: 'US', tipo: 'equity', subyacente: 'PYPL' },
  { ticker: 'QCOM', nombre: 'Qualcomm', pais: 'US', tipo: 'equity', subyacente: 'QCOM' },
  { ticker: 'SBUX', nombre: 'Starbucks', pais: 'US', tipo: 'equity', subyacente: 'SBUX' },
  { ticker: 'SE', nombre: 'Sea Limited', pais: 'SG', tipo: 'equity', subyacente: 'SE' },
  { ticker: 'SHOP', nombre: 'Shopify', pais: 'CA', tipo: 'equity', subyacente: 'SHOP' },
  { ticker: 'SNOW', nombre: 'Snowflake', pais: 'US', tipo: 'equity', subyacente: 'SNOW' },
  { ticker: 'SONY', nombre: 'Sony', pais: 'JP', tipo: 'equity', subyacente: 'SONY' },
  { ticker: 'SPOT', nombre: 'Spotify', pais: 'LU', tipo: 'equity', subyacente: 'SPOT' },
  { ticker: 'T', nombre: 'AT&T', pais: 'US', tipo: 'equity', subyacente: 'T' },
  { ticker: 'TM', nombre: 'Toyota', pais: 'JP', tipo: 'equity', subyacente: 'TM' },
  { ticker: 'TSLA', nombre: 'Tesla', pais: 'US', tipo: 'equity', subyacente: 'TSLA' },
  { ticker: 'TSM', nombre: 'TSMC', pais: 'TW', tipo: 'equity', subyacente: 'TSM' },
  { ticker: 'UBER', nombre: 'Uber', pais: 'US', tipo: 'equity', subyacente: 'UBER' },
  { ticker: 'UNH', nombre: 'UnitedHealth', pais: 'US', tipo: 'equity', subyacente: 'UNH' },
  { ticker: 'V', nombre: 'Visa', pais: 'US', tipo: 'equity', subyacente: 'V' },
  { ticker: 'VALE', nombre: 'Vale', pais: 'BR', tipo: 'equity', subyacente: 'VALE' },
  { ticker: 'VIST', nombre: 'Vista Energy', pais: 'MX', tipo: 'equity', subyacente: 'VIST' },
  { ticker: 'VZ', nombre: 'Verizon', pais: 'US', tipo: 'equity', subyacente: 'VZ' },
  { ticker: 'WFC', nombre: 'Wells Fargo', pais: 'US', tipo: 'equity', subyacente: 'WFC' },
  { ticker: 'WMT', nombre: 'Walmart', pais: 'US', tipo: 'equity', subyacente: 'WMT' },
  { ticker: 'XOM', nombre: 'Exxon Mobil', pais: 'US', tipo: 'equity', subyacente: 'XOM' },
  { ticker: 'ARKK', nombre: 'ARK Innovation ETF', pais: 'US', tipo: 'etf', subyacente: 'ARKK' },
  { ticker: 'DIA', nombre: 'SPDR Dow Jones', pais: 'US', tipo: 'etf', subyacente: 'DIA' },
  { ticker: 'EEM', nombre: 'iShares MSCI Emerging Markets', pais: 'US', tipo: 'etf', subyacente: 'EEM' },
  { ticker: 'EWZ', nombre: 'iShares MSCI Brazil', pais: 'US', tipo: 'etf', subyacente: 'EWZ' },
  { ticker: 'GLD', nombre: 'SPDR Gold Shares', pais: 'US', tipo: 'etf', subyacente: 'GLD' },
  { ticker: 'HYG', nombre: 'iShares High Yield Corporate Bond', pais: 'US', tipo: 'etf', subyacente: 'HYG' },
  { ticker: 'IWM', nombre: 'iShares Russell 2000', pais: 'US', tipo: 'etf', subyacente: 'IWM' },
  { ticker: 'QQQ', nombre: 'Invesco QQQ', pais: 'US', tipo: 'etf', subyacente: 'QQQ' },
  { ticker: 'SLV', nombre: 'iShares Silver Trust', pais: 'US', tipo: 'etf', subyacente: 'SLV' },
  { ticker: 'SPY', nombre: 'SPDR S&P 500', pais: 'US', tipo: 'etf', subyacente: 'SPY' },
  { ticker: 'TLT', nombre: 'iShares 20+ Year Treasury', pais: 'US', tipo: 'etf', subyacente: 'TLT' },
  { ticker: 'XLE', nombre: 'Energy Select Sector SPDR', pais: 'US', tipo: 'etf', subyacente: 'XLE' },
  { ticker: 'XLF', nombre: 'Financial Select Sector SPDR', pais: 'US', tipo: 'etf', subyacente: 'XLF' },
] as const;

const adrByTicker = new Map(ADR_CATALOG.map((row) => [row.ticker, row]));
const cedearByTicker = new Map(CEDEAR_CATALOG.map((row) => [row.ticker, row]));

export function lookupAdr(ticker: string): AdrRef | undefined {
  return adrByTicker.get(ticker.trim().toUpperCase());
}

export function lookupCedear(ticker: string): CedearRef | undefined {
  return cedearByTicker.get(ticker.trim().toUpperCase());
}

/** Etiqueta corta para tablas: "ADR", "CEDEAR" o "ADR · CEDEAR". */
export function adrCedearLabel(ticker: string): string {
  const tags: string[] = [];
  if (lookupAdr(ticker)) tags.push('ADR');
  if (lookupCedear(ticker)) tags.push('CEDEAR');
  return tags.join(' · ');
}
