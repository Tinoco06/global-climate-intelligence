/**
 * Plain-language glossary (Spanish). Plain wording comes first in the UI; the technical term, its limits and its
 * source stay one click away through the InfoTip component. Content approved by the project owner: change with care.
 */
export interface GlossaryEntry {
  /** Plain title, shown first. */
  plain: string;
  /** Technical term, shown on demand. */
  term: string;
  /** Qué significa */
  means: string;
  /** Qué nos dice */
  tells: string;
  /** Limitaciones */
  limits: string;
  source?: string;
}

export const glossary = {
  spi3: {
    plain: 'Indicador de sequía de los últimos 3 meses',
    term: 'SPI-3 (Standardized Precipitation Index, acumulación de 3 meses)',
    means:
      'Compara la lluvia acumulada en los últimos 3 meses con la lluvia habitual de esa misma época en 1991–2020. 0 es lo habitual; los valores negativos indican menos lluvia de lo habitual y los positivos, más.',
    tells:
      'Un valor de −1 o menos indica lluvia claramente por debajo de lo habitual. Por construcción del índice, en condiciones normales algo así ocurre aproximadamente 1 de cada 6 veces; −2 o menos, aproximadamente 1 de cada 40.',
    limits:
      'Solo mide lluvia. No mide humedad del suelo, estado de cultivos o pastos, disponibilidad de agua ni pérdidas. Es un indicador histórico (lo que ya pasó), no un pronóstico.',
    source: 'Copernicus, Observatorio Global de Sequía (JRC). Escala de la OMM, guía del SPI (OMM-N.º 1090).',
  },
  chirps: {
    plain: 'Estimación de lluvia basada en satélites y estaciones',
    term: 'CHIRPS v3 (Climate Hazards Group InfraRed Precipitation with Station data), malla de 0.05°',
    means: 'Combina observaciones de satélite con registros de estaciones meteorológicas para estimar la lluvia.',
    tells: 'Ofrece el detalle espacial más fino de GCI (celdas de unos 5 km).',
    limits:
      'Es una estimación, no una medición directa en cada lugar. Su malla es más fina que la información real que contiene. Incorpora información de ERA5, por lo que coincidir con ERA5 no es una confirmación independiente.',
  },
  era5: {
    plain: 'Reconstrucción histórica de las condiciones climáticas',
    term: 'ERA5 (reanálisis del ECMWF / Copernicus), malla de 0.25°',
    means: 'Un modelo meteorológico que reconstruye el clima pasado combinando millones de observaciones.',
    tells: 'Da una segunda visión, independiente en su método, de la lluvia de los últimos meses.',
    limits:
      'Celdas de unos 28 km: en departamentos pequeños como Valle hay muy pocas celdas y el resultado es poco detallado. No distingue mar de tierra en la costa.',
  },
  regionMean: {
    plain: 'Promedio de la región',
    term: 'Media ponderada por área del SPI-3 de las celdas (método M3, provisional)',
    means:
      'El promedio del indicador en todo el territorio de la región, dando más peso a las celdas que cubren más superficie.',
    tells: 'Resume en un número la situación general de la región.',
    limits:
      'Oculta las diferencias dentro de la región. No es un SPI calculado para la región como un todo. El método está pendiente de confirmación.',
  },
  yearsBand: {
    plain: 'Banda de los años anteriores',
    term: 'Mínimo, máximo y mitad central (cuantiles 25 % y 75 %, método lineal) de la media regional de cada año completo, por periodo de 10 días',
    means:
      'Para cada periodo de 10 días se toman las medias de la región de todos los años completos de referencia. La zona clara va del valor más bajo al más alto. La zona oscura es la mitad central de los años: los que quedan al quitar el cuarto más alto y el cuarto más bajo.',
    tells: 'Muestra entre qué valores se movió, año tras año, la media de la región en esa época del año.',
    limits:
      'Es un rango y un conteo, no un pronóstico. Cada fuente (CHIRPS o ERA5) tiene su propia banda y nunca se mezclan. Como el proveedor calcula el indicador con 1991–2020 como periodo de referencia, en esos años las medias tienden a 0 por construcción.',
  },
  ensoAnalogs: {
    plain: 'Años con un Niño parecido',
    term: 'RONI (Relative Oceanic Niño Index, índice oceánico de El Niño relativo), de NOAA CPC',
    means:
      'El RONI mide cuánto más cálida o más fría que lo habitual está la superficie del mar en el Pacífico tropical, trimestre a trimestre. Un episodio de El Niño es una racha de {rachas} trimestres seguidos o más con RONI de {minimo} o más. Aquí se muestran todos los episodios del historial de GCI cuyo pico fue de {pico} o más.',
    tells:
      'Muestra, lado a lado, qué pasó con la lluvia de la región de julio a junio en cada uno de esos episodios, junto con el episodio actual y el rango de los años de referencia.',
    limits:
      'Es historia, no un pronóstico: no anticipa la lluvia de ningún año por venir. Los episodios son pocos y distintos entre sí, y El Niño explica solo una parte de la lluvia. No se calcula ninguna cifra que resuma los episodios y no se ordenan.',
    source: 'NOAA, Centro de Predicción del Clima (CPC): índice RONI.',
  },
  yearsAtOrBelow: {
    plain: 'Cuántos años tuvieron una media igual o más baja',
    term: 'Conteo de años completos de referencia con la media regional ≤ la del año actual, en el mismo periodo de 10 días',
    means:
      'Se cuenta, entre los años completos de referencia, cuántos tuvieron en esa misma fecha una media igual o más baja que la del año actual. Los años se listan por año, no por valor.',
    tells: 'Ubica el valor del año actual entre los años anteriores solo con un conteo: «ninguno», «1», «12 de 35».',
    limits:
      'No ordena los años ni señala a ninguno. No es un pronóstico. Usa una sola fuente a la vez y solo los años que tienen dato en esa fecha. No indica daños ni pérdidas.',
  },
  shareDry: {
    plain: 'Territorio con lluvia claramente por debajo de lo habitual',
    term: 'Fracción del área válida con SPI-3 ≤ −1',
    means: 'Qué parte del territorio tuvo un déficit de lluvia al menos moderado.',
    tells: 'Indica qué tan extendido está el déficit de lluvia, no solo su intensidad.',
    limits: 'El umbral −1 viene de la leyenda del proveedor. No indica daños ni pérdidas.',
  },
  shareExtreme: {
    plain: 'Territorio con déficit de lluvia extremo',
    term: 'Fracción del área válida con SPI-3 ≤ −2',
    means: 'Qué parte del territorio tuvo un déficit de lluvia extremo, poco frecuente.',
    tells: 'Señala dónde el déficit de lluvia es más inusual.',
    limits:
      'Que la lluvia sea muy baja respecto a lo habitual no mide por sí solo el impacto en cultivos, ganado o agua.',
  },
  validArea: {
    plain: 'Territorio con datos',
    term: 'Fracción de área válida',
    means: 'Qué parte de la región tiene datos para la fecha elegida.',
    tells: 'Si es menor al 100 %, el resultado describe solo la parte con datos.',
    limits: 'Las celdas sin datos nunca se cuentan como cero.',
  },
  cells: {
    plain: 'Celdas de datos que cubren la región',
    term: 'Equivalentes de celda completa',
    means: 'Cuántas celdas de la malla del producto cubren la región.',
    tells: 'Con menos de 3, el resultado es poco detallado para esa región.',
    limits: 'Una malla gruesa no puede describir diferencias locales (ADR-0012). No hay datos municipales.',
  },
  partial: {
    plain: 'Datos disponibles hasta {fecha}',
    term: 'Cobertura de datos del año',
    means: 'Un año completo tiene 36 periodos de 10 días. En el año en curso, los datos llegan hasta la última fecha publicada por cada fuente.',
    tells: 'Las comparaciones con el pasado vienen del propio indicador, que ya compara con 1991–2020.',
    limits: 'Los valores pueden ser revisados por el proveedor. Cada año se muestra por separado: la interfaz no calcula estadísticas entre años.',
  },
  historical: {
    plain: 'Lo que ya pasó, no un pronóstico',
    term: 'Indicador histórico (observación estimada y reanálisis)',
    means: 'Describe la lluvia de los meses anteriores a la fecha elegida.',
    tells: 'Sirve para entender la situación actual.',
    limits: 'No anticipa la lluvia futura. Para eso está la sección Perspectivas.',
  },
  seasonalForecast: {
    plain: 'Pronóstico estacional: lo que podría pasar',
    term: 'Pronóstico estacional probabilístico (3 meses)',
    means: 'Estima cómo podrían ser los próximos 3 meses comparados con lo habitual, expresado como probabilidades.',
    tells: 'Ayuda a anticipar si la temporada se inclina a ser más seca o más lluviosa, más cálida o más fresca.',
    limits:
      'No es el pronóstico del tiempo de un día concreto ni dice cuánta lluvia caerá. Su acierto es limitado y cambia según la región y la época del año.',
  },
  terciles: {
    plain: 'Escenarios: por debajo, cerca o por encima de lo normal',
    term: 'Probabilidades por tercil (bajo lo normal, normal, sobre lo normal)',
    means:
      'Los años de referencia se dividen en tres grupos del mismo tamaño: los más bajos, los intermedios y los más altos. El pronóstico da la probabilidad de que la próxima temporada caiga en cada grupo.',
    tells:
      'Sin ninguna información, cada escenario tendría 33 %. Cuanto más se aleja una probabilidad de 33 %, más se inclina el pronóstico hacia ese escenario.',
    limits:
      'El escenario más probable no es seguro: con 45 % para «por debajo de lo normal» todavía hay 55 % de que sea normal o por encima. No indica cantidades exactas.',
  },
  iri: {
    plain: 'Pronóstico calibrado de la Universidad de Columbia',
    term: 'IRI (Columbia Climate School), NMME con calibración ELR (regresión logística extendida)',
    means:
      'Parte de los modelos del conjunto NMME y ajusta sus probabilidades con un método estadístico, para que reflejen mejor cuánto han acertado esos modelos en el pasado.',
    tells: 'Da probabilidades más moderadas que el conjunto sin calibrar.',
    limits:
      'Celdas de unos 110 km. La documentación detallada, el periodo de referencia y la licencia no se pudieron verificar en esta versión.',
    source: 'IRI Data Library, NMME_Seasonal_Forecast (Precipitation_ELR, Temperature_ELR).',
  },
  nmme: {
    plain: 'Conjunto de modelos de Norteamérica, sin calibrar',
    term: 'NMME (North American Multi-Model Ensemble), probabilidades del ensamble de 79 miembros, NOAA CPC',
    means: 'Cuenta cuántos de los 79 escenarios simulados por varios modelos climáticos caen en cada categoría.',
    tells: 'Muestra hacia dónde apuntan los modelos en bruto.',
    limits:
      'Al no estar calibrado, puede expresar más seguridad de la que justifica el acierto real de los modelos; por eso aparecen probabilidades cercanas a 100 %. Celdas de unos 110 km.',
    source: 'NOAA Climate Prediction Center, NMME/prob/netcdf. Terciles de los retropronósticos 1982–2010.',
  },
  outlookCells: {
    plain: 'Escala del pronóstico: zonas de unos 110 km',
    term: 'Malla de 1° de latitud y longitud',
    means: 'Cada celda del pronóstico cubre una zona de unos 110 × 110 km.',
    tells: 'Describe la tendencia de una zona amplia, no de un lugar concreto.',
    limits:
      'No distingue municipios ni departamentos pequeños: Choluteca y Valle quedan dentro de unas pocas celdas compartidas con otras zonas.',
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryId = keyof typeof glossary;

/**
 * Legend class names, from the WMO SPI user guide scale, keyed by the catalog legend class ids.
 * The numeric interval always stays visible next to the name (see classLabel in domain/classes.ts).
 */
export const spiClasses = {
  dry_3: 'Déficit extremo de lluvia',
  dry_2: 'Déficit severo',
  dry_1: 'Déficit moderado',
  normal: 'Cerca de lo habitual',
  wet_1: 'Exceso moderado',
  wet_2: 'Exceso alto',
  wet_3: 'Exceso extremo de lluvia',
} as const;

export type SpiClassId = keyof typeof spiClasses;

/** Fixed statement shown wherever the drought indicator is presented as a headline. */
export const notMeasured =
  'El indicador de sequía mide solo la lluvia: no mide humedad del suelo, estado de los cultivos, pastos, disponibilidad de agua ni pérdidas.';

/** Replace {name} placeholders (e.g. {fecha}) in a glossary text. */
export function fillGlossary(text: string, vars?: Record<string, string>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}
