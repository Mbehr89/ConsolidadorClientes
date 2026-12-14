/** Contrato del Excel que la app exporta y vuelve a importar. La IA tiene que respetarlo. */

export const GLOSARIO_SHEET = 'Glosario';
export const CONVERSIONES_SHEET = 'Conversiones';

export const GLOSARIO_HEADERS = [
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
] as const;

export const CONVERSION_HEADERS = [
  'tipo',
  'ticker_local',
  'ticker_exterior',
  'nombre',
  'pais',
  'unidades_locales',
  'unidades_exterior',
  'notas',
] as const;

export const GLOSARIO_REQUIRED_HEADERS = ['ticker', 'lista', 'nombre', 'clase', 'pais', 'es_etf'] as const;

export const CONVERSION_REQUIRED_HEADERS = [
  'tipo',
  'ticker_local',
  'ticker_exterior',
  'unidades_locales',
  'unidades_exterior',
] as const;

export const GLOSSARY_CLASES = [
  'equity',
  'bond',
  'cash',
  'fund',
  'option',
  'etf',
  'on',
  'letra',
  'other',
] as const;

export const GLOSSARY_MONEDA_SUBTIPOS = [
  'money_market_ars',
  'money_market_usd',
  'ars',
  'mep',
  'cable',
  'especie_7000',
  'especie_10000',
] as const;

export const GLOSSARY_AI_INSTRUCTIONS = `INSTRUCCIONES PARA LA IA

Vas a completar un Excel de Consolidador. Devolvé el mismo archivo .xlsx. La app solo importa las hojas Glosario y Conversiones. La primera fila de cada hoja es el encabezado. No agregues una fila de título, no combines celdas y no escribas nada arriba del encabezado.

HOJA Glosario
Encabezados exactos, la app los busca por nombre:
ticker | lista | nombre | descripcion | clase | pais | es_etf | moneda_subtipo | brokers | ocurrencias | estado | fuente | referencia_adr_cedear | faltantes

Obligatorios: ticker, lista, nombre, clase, pais, es_etf.

- No agregues ni borres filas. No cambies ticker: algunos ya traen espacios, %, +, / o paréntesis (bonos, opciones y cash). La app los guarda así, tal cual el archivo del broker.
- lista solo puede ser: confirmado | pendiente
- Si completás un pendiente y el dato es confiable, cambiá lista a confirmado. Si dudás, dejá pendiente. Con lista=pendiente la app no guarda el nombre.
- clase solo puede ser: equity | bond | cash | fund | option | etf | on | letra | other
- pais: código ISO-2 en mayúsculas (US, AR, BR). Vacío solo si lista=pendiente.
- es_etf solo puede ser: si | no. Poné si cuando clase es etf, y no en cualquier otro caso.
- nombre: nombre del instrumento, no repetir el ticker, máximo 200 caracteres.
- moneda_subtipo: vacío, o uno de: money_market_ars | money_market_usd | ars | mep | cable | especie_7000 | especie_10000
- No hace falta tocar descripcion, brokers, ocurrencias, estado, fuente, referencia_adr_cedear ni faltantes: la app no los importa.

HOJA Conversiones
Encabezados exactos:
tipo | ticker_local | ticker_exterior | nombre | pais | unidades_locales | unidades_exterior | notas

Obligatorios: tipo, ticker_local, ticker_exterior, unidades_locales, unidades_exterior.

Significado, siempre el mismo: unidades_locales del ticker_local equivalen a unidades_exterior del ticker_exterior.

- tipo=cedear: ticker_local es el CEDEAR en BYMA y ticker_exterior es la acción o el ETF afuera. Ejemplo: 20 CEDEARs AAPL = 1 acción AAPL → unidades_locales=20 y unidades_exterior=1. Si 1 CEDEAR representa 4 acciones afuera → unidades_locales=1 y unidades_exterior=4.
- tipo=adr: ticker_local es la acción ordinaria en BYMA y ticker_exterior es el ADR en Estados Unidos. Ejemplo: 10 acciones YPFD = 1 ADR YPF → unidades_locales=10 y unidades_exterior=1.

- tipo solo puede ser: cedear | adr
- No cambies tipo, ticker_local ni ticker_exterior.
- Los dos números son mayores que 0. Usá punto si hace falta un decimal (2.5). Sin separador de miles. No escribas texto, ni "20 a 1", ni "N/A", ni 0.
- Alternativa que la app también lee: si unidades_exterior queda vacía, podés poner el ratio en unidades_locales como 20:1 o 1:4.
- Si no conocés el ratio, dejá las dos celdas de unidades vacías. No inventes.
- pais: ISO-2 o vacío.
- notas: texto libre opcional. La app lo guarda y no lo usa para calcular.

Devolvé el xlsx. No lo conviertas a CSV ni a una tabla en el chat.`;
